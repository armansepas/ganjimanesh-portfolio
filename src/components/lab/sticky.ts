type Note = { text?: string; plain?: boolean; color: string };

export function paper(mark: Note) {
  const node = document.createElement('div');
  node.className = 'note';
  node.classList.toggle('plain', !!mark.plain);
  node.style.setProperty('--tone', mark.color);
  const copy = document.createElement('div');
  copy.className = 'note-copy';
  copy.dir = 'auto';
  copy.textContent = mark.text ?? '';
  node.append(copy);
  return node;
}

export function openNote(
  node: HTMLElement,
  mark: Note,
  save: () => void,
  finish: () => void,
  resize: (factor: number) => void,
  point?: PointerEvent,
) {
  // Resolve the click on the static text before inserting the editor.
  const caret = point && document.caretPositionFromPoint?.(point.clientX, point.clientY);
  const template = document.querySelector<HTMLTemplateElement>('#note-editor')!;
  node.append(template.content.cloneNode(true));
  const field = node.querySelector('textarea')!;
  const copy = node.querySelector<HTMLElement>('.note-copy')!;
  const controls = node.querySelector<HTMLElement>('.note-actions')!;
  const plain = controls.querySelector<HTMLButtonElement>('[data-plain]')!;
  const done = controls.querySelector<HTMLButtonElement>('[data-done]')!;
  let timer = 0,
    closed = false;
  node.classList.add('editing');
  copy.setAttribute('aria-hidden', 'true');
  field.value = mark.text ?? '';
  plain.ariaPressed = String(!!mark.plain);
  function sync() {
    mark.text = field.value;
    copy.textContent = field.value;
    clearTimeout(timer);
    timer = window.setTimeout(save, 160);
  }
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    observer.disconnect();
    node.removeEventListener('focusout', blur);
    field.remove();
    controls.remove();
    copy.removeAttribute('aria-hidden');
    node.classList.remove('editing');
    node.style.removeProperty('--edit-height');
    finish();
  }
  function blur(e: FocusEvent) {
    if (!node.contains(e.relatedTarget as Node | null)) close();
  }
  function end() {
    close();
    document.getElementById('ink')!.focus({ preventScroll: true });
  }
  field.oninput = sync;
  field.onkeydown = (e) => {
    if (!e.isComposing && (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey)))) {
      e.preventDefault();
      e.stopPropagation();
      end();
    }
  };
  // Keep focus and the text selection intact when the paper style changes.
  controls.onmousedown = (e) => e.preventDefault();
  // Mobile browsers can suppress the synthesized click after a resize drag.
  controls.addEventListener(
    'touchend',
    (event) => {
      const button = (event.target as Element).closest('button');
      if (!button || event.touches.length || !event.cancelable) return;
      const { clientX, clientY } = event.changedTouches[0];
      const box = button.getBoundingClientRect();
      event.preventDefault();
      if (
        clientX >= box.left &&
        clientX <= box.right &&
        clientY >= box.top &&
        clientY <= box.bottom
      )
        button.click();
    },
    { passive: false },
  );
  for (const [selector, factor] of [
    ['[data-grow]', 1.2],
    ['[data-shrink]', 1 / 1.2],
  ] as const) {
    controls.querySelector<HTMLButtonElement>(selector)!.onclick = () => {
      resize(factor);
      field.focus({ preventScroll: true });
    };
  }
  plain.onclick = () => {
    mark.plain = !mark.plain;
    plain.ariaPressed = String(mark.plain);
    node.classList.toggle('plain', mark.plain);
    sync();
    field.focus({ preventScroll: true });
  };
  done.onclick = end;
  node.addEventListener('focusout', blur);
  function place() {
    const box = node.getBoundingClientRect();
    const scale = box.width / node.offsetWidth;
    if (!scale) return;
    node.style.setProperty(
      '--edit-height',
      Math.max(120, (innerHeight - box.top - 68) / scale) + 'px',
    );
    // The paper scales in board coordinates. Controls stay finger-sized on screen.
    const right = Math.max(controls.offsetWidth + 8, Math.min(innerWidth - 8, box.right));
    controls.classList.toggle('below', box.top < 105);
    controls.style.right = (box.right - right) / scale + 'px';
    controls.style.setProperty('--gap', (box.top < 105 ? 32 : 7) / scale + 'px');
    controls.style.transform = 'scale(' + 1 / scale + ')';
  }
  const observer = new ResizeObserver(place);
  observer.observe(node);
  place();
  field.focus({ preventScroll: true });
  const offset = caret && caret.offsetNode === copy.firstChild ? caret.offset : field.value.length;
  field.setSelectionRange(offset, offset);
  return { node, close, place, sync };
}
