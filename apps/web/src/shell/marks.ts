/** Outlines every unfinished part, for contributors. The outline itself is in stubs.css. */
const MARKS = 'ov.marks';
export const marksOn = () => { try { return localStorage.getItem(MARKS) === '1'; } catch { return false; } };
export const showMarks = (on: boolean) => { document.documentElement.toggleAttribute('data-show-stubs', on); };
export function setMarks(on: boolean): void { try { localStorage.setItem(MARKS, on ? '1' : '0'); } catch { /* Storage is full or turned off. */ } showMarks(on); }
