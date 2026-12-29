import { ProviderError, type ProviderAdapter } from '@openheygen/contracts';

type BrowserWriter = (request:{
  prompt:string; system:string; maxTokens:number; signal:AbortSignal;
  onProgress:(percent:number,label:string)=>void;
})=>Promise<string>;
let write:BrowserWriter|undefined;
export function setBrowserWriter(value:BrowserWriter|undefined) { write = value; }

const id = 'browser-writer';
const about = 'Your words stay on this device. First use may download 367 MB.';
const maxChars = 4800;
/** Titles before a name and dotted initials such as "U.S.". Their dot rarely ends a sentence. */
const ABBREVIATION = /(?:^|[\s"'“‘«(])(?:(?:Mr|Mrs|Ms|Dr|Prof|St|Mt|Gen|Col|Capt|Lt|Sgt|Sen|Rev|Hon|vs)\.|(?:\p{L}\.){2,})\s*$/u;
function scenes(text:string) {
  // Preserve explicit paragraph breaks. A short script returned in a single paragraph
  // can still be divided into sentences on the editable storyboard.
  // A list marker is followed by a space, so "3.5 million" and "-5 degrees" stay whole.
  const rows = text.trim().split(/\n+/).map(row=>row.trim()
    .replace(/^(?:(?:scene|slide)\s*\d+\s*[.):-]\s*|(?:\d+[.)]|[-*•])\s+)/i,'').trim()).filter(Boolean);
  if (rows.length!==1 || typeof Intl.Segmenter==='undefined') return rows;
  const sentences:string[] = [];
  for (const {segment} of new Intl.Segmenter('en',{granularity:'sentence'}).segment(rows[0]!)) {
    const last = sentences.at(-1);
    if (last!==undefined && ABBREVIATION.test(last)) sentences[sentences.length-1] = last+segment;
    else sentences.push(segment);
  }
  return sentences.map(sentence=>sentence.trim()).filter(Boolean);
}

export const browserWriter:ProviderAdapter = {
  manifest:{
    id, name:'SmolLM2 English', tagline:'Free, local English script drafts. '+about,
    dataSent:about, location:'browser', stages:['script'], credentials:[], worksInBrowser:true,
    docsUrl:'https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct',
  },
  check:async()=>write && globalThis.crypto?.subtle && typeof Worker!=='undefined' && typeof WebAssembly!=='undefined'
    ? {ok:true,message:'This browser supports local writing. '+about}
    : {ok:false,message:'Use a recent browser on a secure page or reopen the local app.'},
  script:{
    async write({instruction,language,targetSeconds,format},{signal,onProgress}) {
      signal.throwIfAborted();
      if (!write) throw new ProviderError(id,'unsupported','Reopen the local app to start the writer.');
      if (language && !/^(en([-_].*)?|english(\s.*)?)$/i.test(language.trim())) {
        throw new ProviderError(id,'unsupported','This writer drafts in English. Choose another writer for the selected language.');
      }
      const prompt=instruction.trim();
      if (!prompt || prompt.length>maxChars) throw new ProviderError(id,'invalid-input','Enter up to '+maxChars+' characters for this writer.');
      const words = Math.max(15,Math.min(220,Math.round((targetSeconds || 30)*2.2)));
      const formatHint = format==='slides'?'one short paragraph for each slide':'one short sentence per scene';
      const system = format==='podcast'
        ? 'Write an English podcast dialogue of about '+words+' words. Alternate between Host: and Guest: on separate lines. Use only these speaker labels and the spoken words. No titles or directions.'
        : 'Write only spoken English narration for a short video. Use about '+words+' words and '+formatHint+'. Separate scenes with a newline. Omit titles, stage directions and speaker labels.';
      const text = await write({prompt,system,maxTokens:Math.min(480,words*2+36),signal,onProgress:(percent,label)=>{
        const loading=/^(Reading|Downloading)/.test(label);
        onProgress?.({phase:loading?'downloading':'running',fraction:percent/100,note:label+(loading?' · '+percent+'%':'')});
      }});
      signal.throwIfAborted();
      const rows = scenes(text);
      if (!rows.length) throw new ProviderError(id,'unknown','No text came back. Try a clearer prompt.');
      return {scenes:rows};
    },
  },
};
