// This module is also embedded verbatim in the downloaded page.
export function bindChoices(root, data) {
  const v = root.querySelector('video');
  const box = root.querySelector('section');
  const restart = root.querySelector('[data-restart]');
  const status = root.querySelector('[role="alert"]');
  let asked = false;
  // The branch video that plays now, or -1 for the main video.
  let clip = -1;
  let frame;
  function stopWatching() {
    if (frame !== undefined) v.cancelVideoFrameCallback(frame);
    frame = undefined;
  }
  function watch() {
    if (asked || data.at >= data.duration || !v.requestVideoFrameCallback) return;
    frame = v.requestVideoFrameCallback((_, info) => {
      frame = undefined;
      if (info.mediaTime >= data.at) show();
      else watch();
    });
  }
  function show() {
    if (asked) return;
    asked = true;
    stopWatching();
    reveal();
  }
  function reveal() {
    v.pause();
    v.controls = false;
    box.hidden = false;
    box.querySelector('button,a')?.focus();
  }
  function begin() {
    stopWatching();
    asked = false;
    clip = -1;
    box.hidden = true;
    ask();
    status.textContent = '';
    v.onloadedmetadata = null;
    v.pause();
    v.preload = 'auto';
    v.src = data.url;
    v.controls = true;
    if (!data.at) show();
    else {
      v.focus();
      watch();
    }
  }
  restart.onclick = begin;
  v.ontimeupdate = () => { if (data.at < data.duration && v.currentTime >= data.at) show(); };
  v.onended = () => {
    if (clip < 0) show();
    else branchEnd();
  };
  v.onplay = () => { if (!box.hidden) v.pause(); };
  v.onerror = () => { status.textContent = 'The video could not play. Try opening it in a browser that supports this format.'; };
  box.className = data.side.toLowerCase();
  box.style.maxHeight = '100%';
  box.style.overflow = 'auto';
  const choices = data.choices.slice();
  if (choices.every(item => item.address)) {
    const end = data.at === data.duration;
    choices.push({text:end ? 'Replay' : 'Continue', time:end ? 0 : data.at});
  }
  function play() {
    v.focus();
    v.play().catch(error => {
      if (error.name !== 'AbortError') status.textContent = 'Press play to continue.';
    });
  }
  function button(text, action) {
    const element = document.createElement('button');
    element.textContent = text;
    element.onclick = () => {
      box.hidden = true;
      v.controls = true;
      action();
    };
    box.append(element);
  }
  function open(next) {
    clip = next;
    v.onloadedmetadata = null;
    v.src = data.clips[next];
    play();
  }
  function ask() {
    const question = document.createElement('h2');
    question.textContent = data.ask;
    box.replaceChildren(question);
    for (const item of choices) {
      if (item.address) {
        const link = document.createElement('a');
        link.textContent = item.text;
        link.href = item.address;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        box.append(link);
      } else button(item.text, () => {
        if (item.clip !== undefined) {
          open(item.clip);
          return;
        }
        const move = () => {
          v.onloadedmetadata = null;
          if (item.end) {
            v.currentTime = v.duration;
            restart.focus();
            return;
          }
          v.currentTime = item.time || 0;
          play();
        };
        if (v.readyState) move();
        else v.onloadedmetadata = move;
      });
    }
  }
  // A branch video ends with its own buttons, and always with a way back.
  function branchEnd() {
    box.replaceChildren();
    for (const item of data.next[clip]) button(item.text, () => open(item.clip));
    button('Watch again', () => {
      v.currentTime = 0;
      play();
    });
    button('Start over', () => {
      begin();
      if (data.at) play();
    });
    reveal();
  }
  begin();
  return () => {
    stopWatching();
    v.ontimeupdate = v.onended = v.onplay = v.onerror = v.onloadedmetadata = restart.onclick = null;
    v.pause();
    v.removeAttribute('src');
    v.load();
  };
}
