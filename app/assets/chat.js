/* EqLar · conversa da casa */
'use strict';
(() => {
  const { html, raw, icon, api, post, toast, sheet, route } = EQ;
  const $ = s => document.querySelector(s);
  const QUICK = ['Já vou', 'Estou terminando, 5 min', 'Pode falar', 'Feito!', 'Faltou produto'];

  const offShift = p => {
    if (!p || p.role !== 'colab' || !p.shift_start || !p.shift_end) return false;
    const now = new Date().toTimeString().slice(0, 5);
    return now < p.shift_start || now > p.shift_end;
  };

  function msgHtml(m, prev) {
    const mine = m.sender_id === EQ.me.id;
    const day = m.at.slice(0, 10), sep = !prev || prev.at.slice(0, 10) !== day;
    let body;
    if (m.kind === 'tarefa') {
      const [label, title, who] = (m.body || '').split('|');
      body = html`<span class="pill a" style="margin-bottom:6px">${label}</span><div><b>${title}</b><br>${who}</div>`;
    } else if (m.kind === 'foto') body = html`<a href="${EQ.base}api/?r=file&t=${m.file}" target="_blank" rel="noopener"><img src="${EQ.base}api/?r=file&t=${m.file}" alt="Foto enviada" loading="lazy"></a>${m.body ? html`<div>${m.body}</div>` : ''}`;
    else if (m.kind === 'audio') body = html`<audio controls preload="none" src="${EQ.base}api/?r=file&t=${m.file}"></audio>`;
    else body = html`${m.body}`;
    const showWho = !mine && EQ.state.thread === 'grupo' && (!prev || prev.sender_id !== m.sender_id || sep);
    return html`${sep ? html`<div class="day-sep">${day === EQ.boot.today ? 'Hoje' : EQ.longDate(day)}</div>` : ''}
      <div class="msg ${mine ? 'me' : ''} ${m.kind === 'tarefa' ? 'task' : ''}" data-id="${m.id}">
        ${showWho ? html`<div class="who" style="color:${EQ.person(m.sender_id).color}">${m.sender}</div>` : ''}${body}
        <time>${EQ.hm(m.at)}</time>
        ${EQ.isManager() && m.kind !== 'tarefa' ? html`<button class="icon-btn mk" data-act="totask" data-id="${m.id}" title="Virar tarefa" aria-label="Virar tarefa">${icon('task')}</button>` : ''}
      </div>`;
  }

  route('/conversa', async (main, q) => open(main, null));
  route('/conversa/:thread', async (main, thread) => open(main, thread), { nav: '/conversa' });

  async function open(main, thread) {
    const t = await api('threads');
    EQ.unread = t.unread; EQ.refreshBadges();
    const cur = thread && t.threads.find(x => x.thread === thread);
    EQ.state.thread = cur ? cur.thread : null;
    main.innerHTML = html`${!cur ? html`<div class="top"><div><h1>Conversa</h1><p>O grupo da casa e as conversas diretas.</p></div></div>` : ''}
      <div class="chat-wrap ${cur ? 'open' : ''}">
      <div class="threads">${t.threads.map(x => html`<a class="thread" href="#/conversa/${x.thread}" ${cur && cur.thread === x.thread ? raw('aria-current="page"') : ''}>
        ${x.person ? EQ.avatar({ name: x.title, color: x.color, role: x.person.role }) : html`<span class="av" style="background:var(--ink)">${icon('team', 'style="width:18px;height:18px"')}</span>`}
        <div style="min-width:0"><b>${x.title}</b><div class="last">${x.last ? (x.last.kind === 'audio' ? 'Áudio' : x.last.kind === 'foto' ? 'Foto' : x.last.kind === 'tarefa' ? 'Nova tarefa' : x.last.body) : 'Sem mensagens ainda'}</div></div>
        ${x.unread ? html`<span class="badge">${x.unread}</span>` : html`<span class="tiny muted">${x.last ? EQ.hm(x.last.at) : ''}</span>`}</a>`)}</div>
      <div class="convo">${cur ? html`
        <div class="convo-h"><a class="icon-btn" href="#/conversa" aria-label="Voltar">${icon('left')}</a>
          <div style="flex:1"><b>${cur.title}</b><small>${cur.person ? (cur.person.online ? 'online agora' : cur.person.shift_start ? `turno ${cur.person.shift_start} às ${cur.person.shift_end}` : '') : 'Todas as pessoas da casa'}</small></div></div>
        <div class="msgs" id="msgs"></div>
        <div class="composer">
          ${offShift(cur.person) ? html`<div class="offshift">${cur.title} está fora do turno. A mensagem fica esperando o próximo turno, sem tocar o celular.</div>` : ''}
          <div class="quick">${QUICK.map(x => html`<button data-act="quick">${x}</button>`)}</div>
          <div class="compose-row">
            <label class="icon-btn" title="Enviar foto" style="cursor:pointer">${icon('camera')}<input type="file" accept="image/*" capture="environment" id="photo" hidden></label>
            <textarea class="input" id="txt" rows="1" placeholder="Mensagem"></textarea>
            <button class="icon-btn" id="micBtn" title="Segure para gravar um áudio" aria-label="Gravar áudio">${icon('mic')}</button>
            <button class="btn" id="sendBtn" aria-label="Enviar" style="padding:11px 13px;border-radius:50%">${icon('send')}</button>
          </div></div>` : html`<div class="empty" style="margin:auto;border:0">Escolha uma conversa.</div>`}</div></div>`.__raw;
    if (!cur) return;

    const box = $('#msgs');
    let msgs = [];
    const paint = (fresh = false) => {
      const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
      box.innerHTML = msgs.map((m, i) => msgHtml(m, msgs[i - 1]).__raw).join('') || '<div class="empty" style="margin:auto;border:0">Comece a conversa.</div>';
      if (fresh || atBottom) box.scrollTop = box.scrollHeight;
    };
    const fetchNew = async (first = false) => {
      const after = msgs.length ? msgs[msgs.length - 1].id : 0;
      const r = await api('messages', { params: { thread: cur.thread, after: first ? 0 : after } });
      if (first) { msgs = r.messages; paint(true); }
      else if (r.messages.length) { msgs.push(...r.messages); paint(); }
    };
    await fetchNew(true);
    EQ.timers.push(setInterval(() => fetchNew().catch(() => { }), 4000));

    const txt = $('#txt');
    const send = async body => {
      body = (body || '').trim(); if (!body) return;
      try { await post('message', { thread: cur.thread, body }); txt.value = ''; await fetchNew(); box.scrollTop = box.scrollHeight; } catch (e) { EQ.fail(e); }
    };
    $('#sendBtn').onclick = () => send(txt.value);
    txt.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(min-width:900px)').matches) { e.preventDefault(); send(txt.value); } });
    txt.addEventListener('input', () => { txt.style.height = 'auto'; txt.style.height = Math.min(120, txt.scrollHeight) + 'px'; });

    const upload = async (blob, name) => {
      const f = new FormData(); f.append('file', blob, name);
      try { await api('upload', { method: 'POST', form: f, params: { thread: cur.thread } }); await fetchNew(); box.scrollTop = box.scrollHeight; } catch (e) { EQ.fail(e); }
    };
    $('#photo').onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      toast('Enviando foto…');
      upload(await shrink(file), 'foto.jpg'); e.target.value = '';
    };

    // Áudio: segurar para gravar, soltar para enviar.
    const mic = $('#micBtn');
    let rec = null, chunks = [], started = 0;
    const startRec = async e => {
      e.preventDefault();
      if (!navigator.mediaDevices || !window.MediaRecorder) return toast('Este navegador não grava áudio.', true);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t)) || '';
        rec = new MediaRecorder(stream, type ? { mimeType: type } : {});
        chunks = []; started = Date.now();
        rec.ondataavailable = ev => chunks.push(ev.data);
        rec.onstop = () => {
          stream.getTracks().forEach(t => t.stop());
          mic.classList.remove('rec');
          if (Date.now() - started < 700) return toast('Segure o botão enquanto fala.');
          const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
          upload(blob, blob.type.includes('mp4') ? 'audio.m4a' : 'audio.webm');
        };
        rec.start(); mic.classList.add('rec');
      } catch { toast('Permita o uso do microfone para gravar.', true); }
    };
    const stopRec = () => { if (rec && rec.state === 'recording') rec.stop(); };
    mic.addEventListener('pointerdown', startRec);
    mic.addEventListener('pointerup', stopRec);
    mic.addEventListener('pointerleave', stopRec);
    mic.addEventListener('contextmenu', e => e.preventDefault());
    EQ.cleanup = stopRec;

    Object.assign(EQ.acts, {
      quick: el => send(el.textContent),
      totask: el => EQ.messageToTask(+el.dataset.id, msgs.find(m => m.id === +el.dataset.id)),
    });
  }

  /** Reduz fotos grandes antes de enviar (economiza dados do celular). */
  async function shrink(file) {
    try {
      const img = await createImageBitmap(file);
      const s = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return await new Promise(r => c.toBlob(b => r(b || file), 'image/jpeg', .82));
    } catch { return file; }
  }

  /** Gestão: transformar uma mensagem em tarefa do dia. */
  EQ.messageToTask = async (id, m) => {
    const cat = await api('catalog');
    const colabs = EQ.colabs();
    const guess = m && m.thread.startsWith('dm:') ? colabs.find(c => m.thread.split(/[:-]/).includes(String(c.id))) : null;
    const s = sheet(html`<h2>Virar tarefa</h2><p class="sub">A tarefa entra na lista do dia e aparece na conversa.</p>
      <div class="stack">
        <label class="field"><span>Tarefa</span><input class="input" name="title" maxlength="120" value="${m && m.kind === 'texto' ? m.body.slice(0, 120) : ''}" required></label>
        <div class="grid2"><label class="field"><span>Para quem</span><select class="input" name="user_id">${colabs.map(c => html`<option value="${c.id}" ${guess && guess.id === c.id ? raw('selected') : ''}>${c.name}</option>`)}</select></label>
        <label class="field"><span>Dia</span><input class="input" type="date" name="date" value="${EQ.boot.today}"></label></div>
        <div class="grid2"><label class="field"><span>Tempo (min)</span><input class="input" type="number" name="minutes" min="5" max="600" step="5" value="30"></label>
        <label class="field"><span>Cômodo</span><select class="input" name="room_id"><option value="">Sem cômodo</option>${cat.rooms.map(r => html`<option value="${r.id}">${r.name}</option>`)}</select></label></div>
        <p class="err"></p></div>
      <div class="actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" data-ok>Criar tarefa</button></div>`);
    s.el.querySelector('[data-ok]').onclick = async () => {
      try {
        const r = await post('message_task', { message_id: id, ...EQ.formData(s.el) });
        s.close();
        toast(r.load > r.cap ? `Tarefa criada. Atenção: o dia passa do limite (${EQ.fmtMin(r.load)} de ${EQ.fmtMin(r.cap)}).` : 'Tarefa criada.', r.load > r.cap);
      } catch (e) { s.el.querySelector('.err').textContent = e.message; }
    };
  };
})();
