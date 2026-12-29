import type { Project } from '@openheygen/contracts';
import { generateScene, renderProject } from '@openheygen/studio-core';
import { resolutionFor, voiceSourceFor } from '../../editor/context.tsx';
import { describeCost, isFatal, planScenes, totalCost, type ScenePlan } from '../../editor/generate.ts';
import { oldJobs } from '../../editor/old-jobs.ts';
import { changeProject, nextRevision } from '../../lib/project-change.ts';
import type { AppServices } from '../../services.tsx';
import { plural } from '../common/format.ts';
import { messageOf } from '../common/use-task.ts';
import { storeVideo } from '../videos/file.ts';
import { batchRows, exclusive, type BatchRow } from './state.ts';
export { queue } from './state.ts';

export interface Job { app: AppServices; projects?: Project[]; only?: string; signal: AbortSignal; progress: (message:string) => void }

export function runBatch(job: Job) {
  return exclusive(async () => {
    const { app, projects, only, signal, progress } = job;
    const { store } = app;
    const previous=batchRows.get();
    if (projects && previous.some(row=>row.status!=='done')) throw Error('Resume or clear the previous batch first.');
    const face = app.bound('talking-photo');
    if (!face || (face.adapter.manifest.location !== 'browser' && !face.adapter.talkingPhoto)) throw Error('Choose an avatar animation source in AI sources first.');
    const resolution = resolutionFor(app, face);
    const [avatars, assets, exports] = await Promise.all([store.avatars.list(), store.assets.list(), store.exports.list()]);
    const rows:BatchRow[]=projects?.map(p=>({id:p.id,status:'pending',output:''}))??previous;
    const plans:Array<{row:BatchRow;project:Project;scenes:ScenePlan[]}>=[];
    const failures:string[]=[];
    const fail=(row:BatchRow,error:unknown)=>{
      row.status='failed';
      failures.push('Video '+(rows.indexOf(row)+1)+' — '+messageOf(error));
      batchRows.set(rows);
    };
    for(const row of rows){
      if(row.status==='done' || (only && row.id!==only)) continue;
      signal.throwIfAborted();
      if(!projects){
        // A tab can close after saving the output and before marking this row complete.
        const existing=exports.find(v=>v.projectId===row.id && (row.output==='legacy' || v.id===row.output));
        if(existing){
          row.output=existing.id;
          row.status='done';
          batchRows.set(rows);
          continue;
        }
      }
      try {
        const project = projects?.find(p=>p.id===row.id) ?? await store.projects.get(row.id);
        if (!project || project.trashedAt) throw Error('Restore the missing project or clear the queue.');
        const scenes = await planScenes({ project, face, resolution, avatars, assets,
          ...(project.scenes.some(s=>s.take) && {inventory:new Map(assets.map(a=>[a.id,a]))}), voiceFor: s => voiceSourceFor(app,s) });
        const blocked = scenes.find(r=>r.state==='blocked');
        if (blocked) throw Error(project.title+' — '+blocked.problems.map(p=>p.message).join(' '));
        const old = oldJobs(project);
        for (const r of scenes) if (old.has(r.scene.id)) throw Error('Check this request in Studio. '+old.get(r.scene.id));
        plans.push({row,project,scenes:scenes.filter(r=>r.state==='needed')});
      } catch(error) {
        if(projects) throw error;
        fail(row,error);
      }
    }
    signal.throwIfAborted();
    if (!plans.length) {
      if(failures.length) throw Error(failures.join(' '));
      return;
    }
    const needed = plans.flatMap(p => p.scenes);
    const providers = [...new Map(needed.flatMap(r => [face, r.voice]).flatMap(p =>
      p ? [[p.adapter.manifest.id, p.adapter.manifest] as const] : [])).values()];
    const cost = describeCost(totalCost(needed.map(p => p.estimate)), needed.length);
    const disclosure = providers.map(p => p.name + ' — ' + p.dataSent).join('\n');
    if (!confirm('Render ' + plural(plans.length,'video') + ' at ' + resolution + '? Generate ' + plural(needed.length,'scene') +
      '. Estimated total ' + cost + '.\n' + disclosure +
      (failures.length?'\n'+failures.length+' blocked videos stay in the queue.':'')+
      '\nContinue only with permission for all voices and portraits. Providers may bill work already sent even if stopped.')) return;
    signal.throwIfAborted();
    if (projects) {
      for(const project of projects) await changeProject(store,project.id,current=>{
        if(current) throw Error('This project already exists. Refresh before starting a new batch.');
        return project;
      });
      batchRows.set(rows);
    }
    const check = (project: Project, stored:Project|undefined) => {
      if (JSON.stringify(stored) !== JSON.stringify(project)) throw Error('The project changed in another tab. Review it before resuming.');
      signal.throwIfAborted();
    };
    for (const [at,{row,project:initial,scenes}] of plans.entries()) {
      let project = initial;
      const label = 'Video ' + (rows.indexOf(row)+1) + ' of ' + rows.length + ' · ';
      try {
        for (const { scene, voice, index } of scenes) {
          check(project,await store.projects.get(project.id));
          const sceneLabel = label + 'Scene ' + (index+1);
          progress(sceneLabel);
          const take = await generateScene({ store, scene, voice, talkingPhoto:face, resolution, signal,
            ownerId:project.id, onProgress:p => progress(sceneLabel + ' · ' + p.step) });
          const next = { ...project, updatedAt:nextRevision(project.updatedAt), scenes:project.scenes.map(s => s.id === scene.id ? {...s, take} : s) };
          await changeProject(store,project.id,current=>{check(project,current);return next;});
          project=next;
        }
        check(project,await store.projects.get(project.id));
        progress(label + 'Rendering');
        const result = await renderProject({ store, project, signal, onProgress:f => progress(label + Math.round(f*100) + '%') });
        check(project,await store.projects.get(project.id));
        // Reserve an exact version before saving so a restart never picks another export.
        row.output=crypto.randomUUID();
        batchRows.set(rows);
        await storeVideo(store,project,result,row.output);
        row.status='done';
        batchRows.set(rows);
      } catch(error) {
        if(signal.aborted){
          row.status='paused';
          batchRows.set(rows);
          throw error;
        }
        fail(row,error);
        // A wrong key or an empty balance fails every video the same way. Going on could still pay for their first steps.
        if(isFatal(error)){
          const rest=plans.slice(at+1);
          for(const next of rest) next.row.status='paused';
          batchRows.set(rows);
          if(rest.length) failures.push(plural(rest.length,'video')+' did not start. Fix the source, then resume the batch.');
          break;
        }
      }
    }
    if(failures.length) throw Error(failures.join(' '));
    app.toast('Completed videos saved in Exported Videos.');
  });
}
