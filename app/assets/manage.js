/* EqLar · gestão: painel, semana e escala, tarefas, etiquetas, equipe e ponto */
'use strict';
(() => {
  const { html, raw, icon, api, post, toast, sheet, route } = EQ;
  const $ = s => document.querySelector(s);
  const M = { manager: true };

  /* ======================= PAINEL ======================= */
  route('/painel', async (main, q) => {
    const date = q.date || EQ.boot.today;
    const d = await api('panel', { params: { date } });
    EQ.state.reasons = d.reasons;
    const T = d.tasks;
    const waiting = T.filter(t => t.status === 'feita' && !t.reviewed_at);
    const notDone = T.filter(t => t.status === 'nao_feita' && !t.reviewed_at);
    const unmarked = d.closed ? T.filter(t => t.status === 'pendente') : [];
    const open = !d.closed ? T.filter(t => t.status === 'pendente') : [];
    const reviewed = T.filter(t => t.reviewed_at || t.status === 'devolvida');
    const allGood = !waiting.length && !notDone.length && !unmarked.length;
    const who = id => EQ.person(id);
    const row = (t, acts, extra = '') => html`<div class="rev" data-id="${t.id}">${EQ.avatar(who(t.user_id), 'sm')}
      <div><div class="t">${t.title}</div><div class="meta">${t.room || 'Sem cômodo'} · ${who(t.user_id).name} · ${EQ.fmtMin(t.eff_minutes)}${t.done_at ? ` · ${t.done_via === 'nfc' ? 'NFC ' : ''}${EQ.hm(t.done_at)}` : ''}${extra}</div>
      ${t.manager_note ? html`<div class="tiny muted" style="margin-top:3px">Anotação: ${t.manager_note}</div>` : ''}</div>
      <div class="acts">${acts}</div></div>`;
    const A = (act, label, cls = 'soft') => html`<button class="btn sm ${cls}" data-act="${act}">${label}</button>`;
    main.innerHTML = html`
      <div class="top"><div><h1>${date === EQ.boot.today ? 'Hoje' : EQ.longDate(date)}</h1><p>${date === EQ.boot.today ? EQ.longDate(date) : ''}${d.closed ? ' · dia fechado' : ''}</p></div>
        <div class="row"><div class="date-nav"><button class="icon-btn" data-act="day" data-d="-1" aria-label="Dia anterior">${icon('left')}</button>
          <input type="date" class="input" style="border:0;padding:6px;width:auto" value="${date}" id="pickDate">
          <button class="icon-btn" data-act="day" data-d="1" aria-label="Próximo dia">${icon('right')}</button></div>
          <button class="btn" data-act="extra">${icon('plus')}Tarefa extra</button></div></div>

      <div class="people">${d.people.map(p => {
        const pct = p.total ? Math.round(p.done / p.total * 100) : 0;
        const ent = p.punches.find(x => x.kind === 'entrada'), sai = [...p.punches].reverse().find(x => x.kind === 'saida');
        return html`<div class="card person"><div class="ring" style="--p:${pct};--c:${p.user.color}"><b>${pct}%</b></div>
          <div style="min-width:0"><b>${p.user.name}</b><div class="small muted">${p.done} de ${p.total} feitas${d.no_time_week[p.user.id] >= 2 ? html` · <span style="color:var(--warn)">"sem tempo" ${d.no_time_week[p.user.id]}x na semana</span>` : ''}</div>
          <div class="loadbar ${p.load > p.cap ? 'over' : ''}" style="--c:${p.user.color}"><i style="width:${Math.min(100, p.load / p.cap * 100)}%"></i></div>
          <div class="tiny muted" style="margin-top:4px">${EQ.fmtMin(p.load)} de ${EQ.fmtMin(p.cap)} · ${ent ? `entrou ${EQ.hm(ent.at)}` : p.works_today ? 'sem entrada' : 'folga'}${sai ? ` · saiu ${EQ.hm(sai.at)}` : ''}</div></div></div>`;
      })}</div>

      ${allGood && T.length ? html`<div class="okbox section">Tudo certo por aqui. ${open.length ? `${open.length} tarefas ainda em andamento.` : 'Nada esperando por você.'}</div>` : ''}

      ${waiting.length ? html`<div class="section"><div class="section-h"><h2>Aguardando sua conferência <span class="pill dark">${waiting.length}</span></h2>
        ${waiting.length > 1 ? html`<button class="btn sm ok" data-act="approveall">Aprovar todas</button>` : ''}</div>
        <div class="list">${waiting.map(t => row(t, [A('approve', 'Aprovar', 'ok'), A('giveback', 'Devolver'), A('more', '…')]))}</div></div>` : ''}

      ${notDone.length ? html`<div class="section"><h2>Não feitas</h2><div class="list">${notDone.map(t => row(t, [A('move', 'Realocar'), A('call', 'Me chame'), A('approve', 'Ciente')],
        html` · <b style="color:var(--warn)">${d.reasons[t.reason] || t.reason}${t.reason_text ? ': ' + t.reason_text : ''}</b>${t.reason_audio ? html`<audio controls preload="none" src="${EQ.base}api/?r=file&t=${t.reason_audio}" style="display:block;margin-top:6px;height:36px;max-width:100%"></audio>` : ''}`))}</div></div>` : ''}

      ${unmarked.length ? html`<div class="section"><h2>Não marcadas até ${EQ.boot.house.day_close}</h2><p class="muted small" style="margin:-6px 0 10px">Feito e não marcado não vale: conta como não feito.</p>
        <div class="list">${unmarked.map(t => row(t, [A('move', 'Realocar'), A('call', 'Me chame'), A('giveback', 'Devolver')]))}</div></div>` : ''}

      <div class="section grid2" style="align-items:start">
        <div><div class="section-h"><h2>Recados</h2><button class="btn sm soft" data-act="note">${icon('plus')}Recado</button></div>
          ${d.tomorrow_notes.length || d.notes.length ? html`<div class="list">${[...d.notes.map(n => [n, date]), ...d.tomorrow_notes.map(n => [n, EQ.addDays(date, 1)])].map(([n, dt]) => html`
            <div class="rev" style="grid-template-columns:1fr auto"><div><div class="t">${n.body}</div><div class="meta">${dt === date ? 'Hoje' : 'Amanhã'} · ${n.user_id ? who(n.user_id).name : 'Todas'} · por ${n.author}</div></div>
            <button class="icon-btn" data-act="rmnote" data-id="${n.id}" aria-label="Apagar recado">${icon('x')}</button></div>`)}</div>` : html`<div class="empty">Nenhum recado. "Amanhã só a louça" cabe aqui.</div>`}</div>
        <div>${open.length ? html`<details class="fold" ${!waiting.length && !notDone.length ? raw('open') : ''}><summary>Em andamento (${open.length})</summary>
          <div class="list">${open.map(t => row(t, [A('move', 'Realocar'), A('more', '…')]))}</div></details>` : ''}
          ${reviewed.length ? html`<details class="fold" style="margin-top:14px"><summary>Conferidas (${reviewed.length})</summary>
          <div class="list">${reviewed.map(t => row(t, [A('reopen', 'Reabrir')], html` · <span class="pill ${EQ.STATUS[t.status]?.[1] || ''}">${EQ.STATUS[t.status]?.[0] || t.status}</span>`))}</div></details>` : ''}</div>
      </div>`.__raw;

    const idOf = el => +el.closest('[data-id]').dataset.id;
    const task = el => T.find(t => t.id === idOf(el));
    const review = async (id, body, msg) => { try { const r = await post('review', { id, ...body }); toast(msg(r)); EQ.render(); return r; } catch (e) { EQ.fail(e); } };
    $('#pickDate').onchange = e => EQ.go('#/painel?date=' + e.target.value);
    Object.assign(EQ.acts, {
      day: el => EQ.go('#/painel?date=' + EQ.addDays(date, +el.dataset.d)),
      approve: el => review(idOf(el), { action: 'aprovar' }, () => 'Aprovada.'),
      approveall: async () => { try { const r = await post('approve_all', { date }); toast(`${r.approved} aprovadas.`); EQ.render(); } catch (e) { EQ.fail(e); } },
      reopen: el => review(idOf(el), { action: 'reabrir' }, () => 'Reaberta para conferência.'),
      giveback: el => giveBack(task(el)),
      move: el => moveTask(task(el)),
      call: el => callTalk(task(el)),
      more: el => {
        const t = task(el);
        const s = sheet(html`<h2>${t.title}</h2><p class="sub">${t.room || ''} · ${who(t.user_id).name}</p><div class="opts">
          ${t.status === 'feita' ? html`<button class="opt" data-a="giveback">Fez mal feito: devolver com anotação</button>` : ''}
          <button class="opt" data-a="move">Realocar para outro dia ou pessoa</button>
          <button class="opt" data-a="call">Me chame para conversar</button>
          ${t.source !== 'escala' || t.status === 'pendente' ? html`<button class="opt" data-a="remove">Tirar desta data</button>` : ''}</div>`);
        s.el.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
          s.close();
          if (b.dataset.a === 'giveback') giveBack(t);
          if (b.dataset.a === 'move') moveTask(t);
          if (b.dataset.a === 'call') callTalk(t);
          if (b.dataset.a === 'remove') { try { await post('task_remove', { id: t.id }); toast('Tirada desta data.'); EQ.render(); } catch (e) { EQ.fail(e); } }
        });
      },
      note: () => noteSheet(date),
      rmnote: async el => { try { await post('note_remove', { id: +el.dataset.id }); EQ.render(); } catch (e) { EQ.fail(e); } },
      extra: () => extraTask(date),
    });

    function giveBack(t) {
      const s = sheet(html`<h2>Devolver "${t.title}"</h2><p class="sub">A tarefa volta para ${who(t.user_id).name} no próximo dia de trabalho, com a sua anotação.</p>
        <label class="field"><span>O que precisa ser refeito (obrigatório)</span><textarea class="input" name="note" maxlength="500" placeholder="Ex.: ficou gordura no fogão e no exaustor."></textarea></label>
        <p class="err"></p><div class="actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn warn" data-ok>Devolver</button></div>`);
      s.el.querySelector('[data-ok]').onclick = async () => {
        try {
          const r = await post('review', { id: t.id, action: 'devolver', note: s.el.querySelector('[name=note]').value });
          s.close(); toast(`Devolvida para ${EQ.shortDate(r.to_date)}.`); EQ.render();
        } catch (e) { s.el.querySelector('.err').textContent = e.message; }
      };
    }
    function callTalk(t) {
      const s = sheet(html`<h2>Me chame para conversar</h2><p class="sub">Vai uma mensagem direta para ${who(t.user_id).name} sobre "${t.title}".</p>
        <label class="field"><span>Quer acrescentar algo? (opcional)</span><input class="input" name="note" maxlength="300"></label>
        <div class="actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" data-ok>Enviar</button></div>`);
      s.el.querySelector('[data-ok]').onclick = async () => {
        try { const r = await post('review', { id: t.id, action: 'chamar', note: s.el.querySelector('[name=note]').value }); s.close(); toast('Mensagem enviada.'); EQ.go('#/conversa/' + r.thread); }
        catch (e) { EQ.fail(e); }
      };
    }
  }, M);

  /** Realocar: escolhe dia e pessoa, mostrando se ainda cabe no turno. */
  async function moveTask(t, after) {
    const colabs = EQ.colabs();
    const s = sheet(html`<h2>Realocar "${t.title}"</h2><p class="sub">${EQ.fmtMin(t.eff_minutes)} · hoje com ${EQ.person(t.user_id).name}</p>
      <div class="grid2"><label class="field"><span>Para quem</span><select class="input" name="to_user">${colabs.map(c => html`<option value="${c.id}" ${c.id === t.user_id ? raw('selected') : ''}>${c.name}</option>`)}</select></label>
      <label class="field"><span>Dia</span><input class="input" type="date" name="to_date" value="${EQ.addDays(t.date > EQ.boot.today ? t.date : EQ.boot.today, 1)}"></label></div>
      <div id="fit" style="margin-top:12px"></div>
      <label class="field" style="margin-top:12px"><span>Anotação (opcional)</span><input class="input" name="note" maxlength="300"></label>
      <p class="err"></p><div class="actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" data-ok>Realocar</button></div>`);
    const fit = async () => {
      const f = EQ.formData(s.el);
      try {
        const r = await post('extra_task', { check_only: 1, date: f.to_date, user_id: f.to_user, title: 'x', minutes: t.eff_minutes });
        $('#fit').innerHTML = (r.after > r.cap ? html`<div class="warnbox">Não cabe: o dia fica com ${EQ.fmtMin(r.after)} para um limite de ${EQ.fmtMin(r.cap)}. Passa ${EQ.fmtMin(r.after - r.cap)}.</div>`
          : html`<div class="okbox">Cabe: o dia fica com ${EQ.fmtMin(r.after)} de ${EQ.fmtMin(r.cap)}.</div>`).__raw;
      } catch { }
    };
    s.el.querySelectorAll('select,input[type=date]').forEach(i => i.onchange = fit); fit();
    s.el.querySelector('[data-ok]').onclick = async () => {
      try { const r = await post('review', { id: t.id, action: 'realocar', ...EQ.formData(s.el) }); s.close(); toast(`Realocada para ${EQ.shortDate(r.to_date)}.`); after ? after() : EQ.render(); }
      catch (e) { s.el.querySelector('.err').textContent = e.message; }
    };
  }
  EQ.moveTask = moveTask;

  function noteSheet(date) {
    const s = sheet(html`<h2>Recado</h2><p class="sub">Aparece no topo da lista do dia.</p><div class="stack">
      <label class="field"><span>Recado</span><textarea class="input" name="body" maxlength="500" placeholder="Ex.: amanhã só a louça, a família viaja."></textarea></label>
      <div class="grid2"><label class="field"><span>Para</span><select class="input" name="user_id"><option value="">Todas</option>${EQ.colabs().map(c => html`<option value="${c.id}">${c.name}</option>`)}</select></label>
      <label class="field"><span>Dia</span><input class="input" type="date" name="date" value="${EQ.addDays(date, 1)}"></label></div>
      <p class="err"></p></div><div class="actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" data-ok>Salvar recado</button></div>`);
    s.el.querySelector('[data-ok]').onclick = async () => {
      try { await post('note', EQ.formData(s.el)); s.close(); toast('Recado salvo.'); EQ.render(); } catch (e) { s.el.querySelector('.err').textContent = e.message; }
    };
  }

  async function extraTask(date, userId, after) {
    const cat = await api('catalog');
    const s = sheet(html`<h2>Tarefa extra</h2><p class="sub">Só para este dia. Para repetir toda semana, use a escala.</p><div class="stack">
      <label class="field"><span>Tarefa</span><input class="input" name="title" maxlength="120" list="taskNames" placeholder="Ex.: Limpar o vidro da sala"></label>
      <datalist id="taskNames">${cat.tasks.map(t => html`<option value="${t.title}">`)}</datalist>
      <div class="grid2"><label class="field"><span>Para quem</span><select class="input" name="user_id">${EQ.colabs().map(c => html`<option value="${c.id}" ${c.id === userId ? raw('selected') : ''}>${c.name}</option>`)}</select></label>
      <label class="field"><span>Dia</span><input class="input" type="date" name="date" value="${date}"></label></div>
      <div class="grid2"><label class="field"><span>Tempo (min)</span><input class="input" type="number" name="minutes" value="30" min="5" max="600" step="5"></label>
      <label class="field"><span>Cômodo</span><select class="input" name="room_id"><option value="">Sem cômodo</option>${cat.rooms.map(r => html`<option value="${r.id}">${r.name}</option>`)}</select></label></div>
      <label class="field"><span>Anotação (opcional)</span><input class="input" name="note" maxlength="300"></label>
      <div id="fit"></div><p class="err"></p></div>
      <div class="actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" data-ok>Adicionar</button></div>`);
    const title = s.el.querySelector('[name=title]');
    title.onchange = () => { const t = cat.tasks.find(x => x.title === title.value); if (t) { s.el.querySelector('[name=minutes]').value = t.minutes; s.el.querySelector('[name=room_id]').value = t.room_id; fit(); } };
    const fit = async () => {
      const f = EQ.formData(s.el);
      try {
        const r = await post('extra_task', { ...f, title: 'x', check_only: 1 });
        s.el.querySelector('#fit').innerHTML = (r.after > r.cap ? html`<div class="warnbox">Passa do turno: ${EQ.fmtMin(r.after)} para um limite de ${EQ.fmtMin(r.cap)}. Considere outro dia ou dividir com outra pessoa.</div>`
          : html`<div class="okbox">Cabe no turno: ${EQ.fmtMin(r.after)} de ${EQ.fmtMin(r.cap)}.</div>`).__raw;
      } catch { }
    };
    s.el.querySelectorAll('select,input').forEach(i => i.addEventListener('change', fit)); fit();
    s.el.querySelector('[data-ok]').onclick = async () => {
      try { await post('extra_task', EQ.formData(s.el)); s.close(); toast('Tarefa adicionada.'); after ? after() : EQ.render(); } catch (e) { s.el.querySelector('.err').textContent = e.message; }
    };
  }
  EQ.extraTask = extraTask;

  /* ======================= SEMANA E ESCALA ======================= */
  route('/semana', async (main, q) => {
    const mode = q.modo === 'escala' ? 'escala' : 'semana';
    main.innerHTML = html`<div class="top"><div><h1>${mode === 'escala' ? 'Escala da semana' : 'Semana'}</h1>
      <p>${mode === 'escala' ? 'O modelo que se repete. Arraste uma peça para mudar de dia ou de pessoa.' : 'O que cada pessoa tem em cada dia, com o limite do turno.'}</p></div>
      <div class="tabs"><button aria-pressed="${mode === 'semana'}" data-act="mode" data-m="semana">Esta semana</button><button aria-pressed="${mode === 'escala'}" data-act="mode" data-m="escala">Escala (modelo)</button></div></div>
      <div id="wk"></div>`.__raw;
    EQ.acts.mode = el => EQ.go('#/semana' + (el.dataset.m === 'escala' ? '?modo=escala' : ''));
    if (mode === 'escala') await escala($('#wk'), q); else await semana($('#wk'), q);
  }, M);

  async function semana(box, q) {
    const start = q.inicio || EQ.boot.today;
    const d = await api('week', { params: { start } });
    const showWeekend = d.days.slice(5).some(x => Object.values(x.per).some(p => p.tasks.length));
    const days = showWeekend ? d.days : d.days.slice(0, 5);
    const cols = `140px repeat(${days.length}, 210px)`;
    box.innerHTML = html`<div class="row" style="margin-bottom:14px"><div class="date-nav">
        <button class="icon-btn" data-act="wk" data-d="-7" aria-label="Semana anterior">${icon('left')}</button>
        <b>${EQ.shortDate(d.start)} a ${EQ.shortDate(EQ.addDays(d.start, 6))}</b>
        <button class="icon-btn" data-act="wk" data-d="7" aria-label="Próxima semana">${icon('right')}</button></div>
        ${d.start !== EQ.addDays(EQ.boot.today, -(EQ.isoWd(EQ.boot.today) - 1)) ? html`<button class="btn sm ghost" data-act="wk" data-d="0">Esta semana</button>` : ''}</div>
      <div class="board"><div class="board-grid" style="grid-template-columns:${cols}">
        <div></div>${days.map(x => html`<div class="b-head ${x.date === d.today ? 'today' : ''}">${EQ.WD_LONG[x.weekday]}<small>${EQ.shortDate(x.date)}${x.date === d.today ? ' · hoje' : ''}</small></div>`)}
        ${d.team.map(u => html`<div class="b-person">${EQ.avatar(u, 'sm')}${u.name}</div>
          ${days.map(x => {
            const p = x.per[u.id]; const works = u.workdays.includes(x.weekday);
            return html`<div class="cell ${!works && !p.tasks.length ? 'off' : ''}">
              <div class="cap ${p.load > p.cap ? 'over' : ''}"><span>${EQ.fmtMin(p.load)} de ${EQ.fmtMin(p.cap)}</span>${p.load > p.cap ? html`<span>passa ${EQ.fmtMin(p.load - p.cap)}</span>` : ''}</div>
              <div class="loadbar ${p.load > p.cap ? 'over' : ''}" style="--c:${u.color};margin:0 0 4px"><i style="width:${Math.min(100, p.load / p.cap * 100)}%"></i></div>
              ${p.tasks.map(t => html`<button class="brick st-${t.status} ${t.kind === 'periodica' ? 'periodic' : ''}" style="--c:${u.color}" data-act="wtask" data-date="${x.date}" data-uid="${u.id}" data-key="${t.id || 'a' + t.assignment_id}">
                <b>${t.title}</b><small><span>${EQ.fmtMin(t.eff_minutes)}</span>${t.source !== 'escala' ? html`<span>${t.source === 'extra' ? 'extra' : t.source === 'devolvida' ? 'refazer' : 'remanejada'}</span>` : ''}${t.kind === 'periodica' ? html`<span>periódica</span>` : ''}${EQ.STATUS[t.status]?.[0] && t.status !== 'prevista' ? html`<span>${EQ.STATUS[t.status][0]}</span>` : ''}</small></button>`)}
              <button class="add-brick" data-act="wadd" data-date="${x.date}" data-uid="${u.id}">+ Tarefa extra</button></div>`;
          })}`)}
      </div></div>`.__raw;
    const find = el => d.days.find(x => x.date === el.dataset.date).per[el.dataset.uid].tasks.find(t => String(t.id || 'a' + t.assignment_id) === el.dataset.key);
    Object.assign(EQ.acts, {
      wk: el => EQ.go('#/semana?inicio=' + (+el.dataset.d ? EQ.addDays(d.start, +el.dataset.d) : EQ.boot.today)),
      wadd: el => extraTask(el.dataset.date, +el.dataset.uid, () => EQ.render()),
      wtask: el => {
        const t = find(el);
        const s = sheet(html`<h2>${t.title}</h2><p class="sub">${EQ.longDate(t.date)} · ${EQ.person(t.user_id).name} · ${EQ.fmtMin(t.eff_minutes)}${t.room ? ' · ' + t.room : ''}</p>
          ${t.manager_note ? html`<p class="small" style="margin-bottom:12px">Anotação: ${t.manager_note}</p>` : ''}
          <div class="opts">
            ${t.id && ['pendente', 'nao_feita'].includes(t.status) ? html`<button class="opt" data-a="move">Realocar para outro dia ou pessoa</button>` : ''}
            ${t.assignment_id && ['pendente', 'prevista'].includes(t.status) ? html`<button class="opt" data-a="skip">Pular só nesta data</button>` : ''}
            ${t.id && t.source !== 'escala' && t.status === 'pendente' ? html`<button class="opt" data-a="remove">Remover esta tarefa</button>` : ''}
            <button class="opt" data-close>Fechar</button></div>`);
        s.el.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
          s.close();
          try {
            if (b.dataset.a === 'move') return moveTask(t, () => EQ.render());
            if (b.dataset.a === 'skip') { await post('skip', { assignment_id: t.assignment_id, date: t.date, on: true }); toast('Pulada nesta data.'); }
            if (b.dataset.a === 'remove') { await post('task_remove', { id: t.id }); toast('Removida.'); }
            EQ.render();
          } catch (e) { EQ.fail(e); }
        });
      },
    });
  }

  /* --- escala (modelo): as peças de montar --- */
  async function escala(box, q) {
    const tplId = q.modelo ? +q.modelo : null;
    const cat = await api('catalog', { params: tplId ? { template_id: tplId } : {} });
    const colabs = EQ.colabs();
    const taskOf = id => cat.tasks.find(t => t.id === id) || { title: '?', minutes: 0 };
    const roomOf = id => cat.rooms.find(r => r.id === id);
    const days = [1, 2, 3, 4, 5].concat(cat.assignments.some(a => a.weekday > 5) || colabs.some(c => c.workdays.some(w => w > 5)) ? [6, 7] : []);
    const effMin = a => Math.round(taskOf(a.task_id).minutes * a.share_pct / 100);
    const freqLabel = a => a.freq === 'quinzenal' ? 'quinzenal' : a.freq === 'mensal' ? `${a.nth}ª do mês` : '';
    const tplName = cat.templates.find(t => t.id === cat.template_id)?.name;
    box.innerHTML = html`<div class="row" style="margin-bottom:14px;justify-content:space-between">
        <div class="row"><label class="field" style="min-width:220px"><select class="input" id="tplSel">${cat.templates.map(t => html`<option value="${t.id}" ${t.id === cat.template_id ? raw('selected') : ''}>${t.name}${t.id === cat.active_template ? ' (em uso)' : ''}</option>`)}</select></label>
          ${cat.template_id !== cat.active_template ? html`<span class="pill hold">Editando um modelo que não está em uso</span>` : html`<span class="pill ok">Em uso</span>`}</div>
        <div class="row"><a class="btn sm ghost" href="#/ajustes">Modelos de semana</a><button class="btn sm" data-act="newtask">${icon('plus')}Nova tarefa</button></div></div>
      <div class="board"><div class="board-grid" style="grid-template-columns:140px repeat(${days.length}, 210px)">
        <div></div>${days.map(w => html`<div class="b-head">${EQ.WD_LONG[w]}</div>`)}
        ${colabs.map(u => html`<div class="b-person">${EQ.avatar(u, 'sm')}${u.name}</div>
          ${days.map(w => {
            const list = cat.assignments.filter(a => a.user_id === u.id && a.weekday === w);
            const fixed = list.filter(a => a.freq === 'semanal').reduce((s, a) => s + effMin(a), 0);
            const maxLoad = list.reduce((s, a) => s + effMin(a), 0);
            const over = maxLoad > u.cap_minutes;
            return html`<div class="cell ${!u.workdays.includes(w) ? 'off' : ''}" data-drop data-uid="${u.id}" data-wd="${w}">
              <div class="cap ${over ? 'over' : ''}"><span>${EQ.fmtMin(fixed)}${maxLoad > fixed ? ` a ${EQ.fmtMin(maxLoad)}` : ''} de ${EQ.fmtMin(u.cap_minutes)}</span>${over ? html`<span>passa</span>` : ''}</div>
              <div class="loadbar ${over ? 'over' : ''}" style="--c:${u.color};margin:0 0 4px"><i style="width:${Math.min(100, maxLoad / u.cap_minutes * 100)}%"></i></div>
              ${list.map(a => { const t = taskOf(a.task_id); return html`<button class="brick ${a.freq !== 'semanal' ? 'periodic' : ''}" style="--c:${u.color}" draggable="true" data-aid="${a.id}" data-act="asg">
                <b>${t.title}</b><small><span>${EQ.fmtMin(effMin(a))}</span>${a.share_pct < 100 ? html`<span>${a.share_pct}%</span>` : ''}${freqLabel(a) ? html`<span>${freqLabel(a)}</span>` : ''}<span>${roomOf(t.room_id)?.name || ''}</span></small></button>`; })}
              <button class="add-brick" data-act="addasg" data-uid="${u.id}" data-wd="${w}">+ Peça</button></div>`;
          })}`)}
      </div></div>
      <p class="muted small" style="margin-top:8px">Peças tracejadas são periódicas (quinzenais ou mensais): só entram nas semanas em que acontecem. Toque numa peça para editar.</p>`.__raw;

    $('#tplSel').onchange = e => EQ.go('#/semana?modo=escala&modelo=' + e.target.value);
    const save = async (body, msg) => {
      try { await post('assign_save', { template_id: cat.template_id, ...body }); toast(msg); EQ.render(); } catch (e) { EQ.fail(e); }
    };

    // Arrastar e soltar (mouse e toque)
    let dragId = null;
    box.querySelectorAll('.brick[draggable]').forEach(b => {
      b.addEventListener('dragstart', e => { dragId = +b.dataset.aid; b.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', b.dataset.aid); });
      b.addEventListener('dragend', () => { b.classList.remove('dragging'); box.querySelectorAll('.drop').forEach(c => c.classList.remove('drop')); });
    });
    box.querySelectorAll('[data-drop]').forEach(c => {
      c.addEventListener('dragover', e => { e.preventDefault(); c.classList.add('drop'); });
      c.addEventListener('dragleave', () => c.classList.remove('drop'));
      c.addEventListener('drop', e => { e.preventDefault(); c.classList.remove('drop'); moveAsg(dragId, +c.dataset.uid, +c.dataset.wd); });
    });
    const moveAsg = async (aid, uid, wd) => {
      const a = cat.assignments.find(x => x.id === aid); if (!a || (a.user_id === uid && a.weekday === wd)) return;
      const u = colabs.find(c => c.id === uid);
      const after = cat.assignments.filter(x => x.user_id === uid && x.weekday === wd).reduce((s, x) => s + effMin(x), 0) + effMin(a);
      if (after > u.cap_minutes && !await EQ.confirm('Passa do turno', `${u.name} fica com ${EQ.fmtMin(after)} na ${EQ.WD_LONG[wd].toLowerCase()}, para um limite de ${EQ.fmtMin(u.cap_minutes)}. Mover mesmo assim?`, 'Mover assim mesmo', true)) return;
      save({ ...a, user_id: uid, weekday: wd }, `"${taskOf(a.task_id).title}" foi para ${u.name}, ${EQ.WD_LONG[wd].toLowerCase()}.`);
    };

    Object.assign(EQ.acts, {
      asg: el => asgSheet(cat.assignments.find(a => a.id === +el.dataset.aid)),
      addasg: el => asgSheet({ user_id: +el.dataset.uid, weekday: +el.dataset.wd, freq: 'semanal', share_pct: 100, nth: 1 }),
      newtask: () => EQ.taskSheet(null, cat, () => EQ.render()),
    });

    function asgSheet(a) {
      const isNew = !a.id;
      const t = a.task_id ? taskOf(a.task_id) : null;
      const s = sheet(html`<h2>${isNew ? 'Nova peça na escala' : t.title}</h2>
        <p class="sub">${isNew ? `${EQ.person(a.user_id).name}, ${EQ.WD_LONG[a.weekday].toLowerCase()}` : `${roomOf(t.room_id)?.name || ''} · ${EQ.fmtMin(t.minutes)} no total`}</p>
        <div class="stack">
          ${isNew ? html`<label class="field"><span>Tarefa</span><select class="input" name="task_id"><option value="">Escolha…</option>
            ${cat.rooms.map(r => { const ts = cat.tasks.filter(x => x.room_id === r.id); return ts.length ? html`<optgroup label="${r.name}">${ts.map(x => html`<option value="${x.id}">${x.title} (${EQ.fmtMin(x.minutes)})</option>`)}</optgroup>` : ''; })}
            </select><small>Não achou? <button class="link" data-new>Criar tarefa nova</button></small></label>` : html`<input type="hidden" name="task_id" value="${a.task_id}">`}
          <div class="grid2"><label class="field"><span>Quem faz</span><select class="input" name="user_id">${colabs.map(c => html`<option value="${c.id}" ${c.id === a.user_id ? raw('selected') : ''}>${c.name}</option>`)}</select></label>
          <label class="field"><span>Dia</span><select class="input" name="weekday">${[1, 2, 3, 4, 5, 6, 7].map(w => html`<option value="${w}" ${w === a.weekday ? raw('selected') : ''}>${EQ.WD_LONG[w]}</option>`)}</select></label></div>
          <div class="grid2"><label class="field"><span>Frequência</span><select class="input" name="freq">
            ${[['semanal', 'Toda semana'], ['quinzenal', 'A cada 15 dias'], ['mensal', 'Uma vez por mês']].map(([v, l]) => html`<option value="${v}" ${a.freq === v ? raw('selected') : ''}>${l}</option>`)}</select></label>
          <label class="field" data-nth><span>Qual semana do mês</span><select class="input" name="nth">${[1, 2, 3, 4].map(n => html`<option value="${n}" ${a.nth === n ? raw('selected') : ''}>${n}ª</option>`)}</select></label></div>
          <label class="field"><span>Parte da tarefa (para dividir entre duas pessoas)</span><select class="input" name="share_pct">
            ${[100, 75, 50, 25].map(p => html`<option value="${p}" ${a.share_pct === p ? raw('selected') : ''}>${p === 100 ? 'Tarefa inteira' : p + '%'}</option>`)}</select>
            <small>Ex.: 50% com a doméstica A e 50% com a doméstica B. Crie uma peça para cada uma.</small></label>
          <div id="fit"></div><p class="err"></p></div>
        <div class="actions">${!isNew ? html`<button class="btn ghost" data-rm style="color:var(--warn)">Tirar da escala</button><button class="btn ghost" data-edit>Editar tarefa</button>` : html`<button class="btn ghost" data-close>Cancelar</button>`}
          <button class="btn" data-ok>${isNew ? 'Colocar na escala' : 'Salvar'}</button></div>`);
      const nth = s.el.querySelector('[data-nth]');
      const freq = s.el.querySelector('[name=freq]');
      const sync = () => {
        nth.style.visibility = freq.value === 'mensal' ? 'visible' : 'hidden';
        const f = EQ.formData(s.el); const tk = cat.tasks.find(x => x.id === +f.task_id); if (!tk) return s.el.querySelector('#fit').innerHTML = '';
        const u = colabs.find(c => c.id === +f.user_id);
        const after = cat.assignments.filter(x => x.id !== a.id && x.user_id === +f.user_id && x.weekday === +f.weekday).reduce((sum, x) => sum + effMin(x), 0) + Math.round(tk.minutes * f.share_pct / 100);
        s.el.querySelector('#fit').innerHTML = (after > u.cap_minutes ? html`<div class="warnbox">Passa do turno: ${u.name} fica com ${EQ.fmtMin(after)} na ${EQ.WD_LONG[+f.weekday].toLowerCase()} (limite ${EQ.fmtMin(u.cap_minutes)}). Dá para mudar o dia, dividir ou deixar periódica.</div>`
          : html`<div class="okbox">Cabe: ${EQ.fmtMin(after)} de ${EQ.fmtMin(u.cap_minutes)} na ${EQ.WD_LONG[+f.weekday].toLowerCase()}.</div>`).__raw;
      };
      s.el.querySelectorAll('select').forEach(x => x.addEventListener('change', sync)); sync();
      s.el.querySelector('[data-new]')?.addEventListener('click', e => { e.preventDefault(); s.close(); EQ.taskSheet(null, cat, () => EQ.render(), { user_id: a.user_id, weekday: a.weekday, template_id: cat.template_id }); });
      s.el.querySelector('[data-edit]')?.addEventListener('click', () => { s.close(); EQ.taskSheet(t, cat, () => EQ.render()); });
      s.el.querySelector('[data-rm]')?.addEventListener('click', async () => {
        try { await post('assign_remove', { id: a.id }); s.close(); toast('Tirada da escala. Dá para desfazer no histórico.'); EQ.render(); } catch (e) { EQ.fail(e); }
      });
      s.el.querySelector('[data-ok]').onclick = async () => {
        const f = EQ.formData(s.el);
        if (!f.task_id) return s.el.querySelector('.err').textContent = 'Escolha a tarefa.';
        try { await post('assign_save', { ...a, ...f, template_id: cat.template_id }); s.close(); toast(isNew ? 'Peça colocada na escala.' : 'Escala atualizada.'); EQ.render(); }
        catch (e) { s.el.querySelector('.err').textContent = e.message; }
      };
    }
  }

  /* ======================= TAREFAS E CÔMODOS ======================= */
  route('/tarefas', async main => {
    const cat = await api('catalog');
    const colabs = EQ.colabs();
    const areas = [...new Set(cat.rooms.map(r => r.area))];
    const asgOf = tid => cat.assignments.filter(a => a.task_id === tid);
    main.innerHTML = html`<div class="top"><div><h1>Cômodos e tarefas</h1><p>As peças da casa. Crie, edite e organize do seu jeito.</p></div>
      <div class="row"><a class="btn ghost" href="#/etiquetas">${icon('tag')}Etiquetas NFC</a><button class="btn ghost" data-act="room">${icon('plus')}Cômodo</button><button class="btn" data-act="task">${icon('plus')}Tarefa</button></div></div>
      ${areas.map(area => html`<div class="area-h">${area}</div><div class="rooms-grid">${cat.rooms.filter(r => r.area === area).map(r => {
        const ts = cat.tasks.filter(t => t.room_id === r.id);
        return html`<div class="card room-card"><div class="room-top"><h3>${r.name}</h3><button class="icon-btn" data-act="room" data-id="${r.id}" aria-label="Editar cômodo">${icon('more')}</button></div>
          ${ts.length ? ts.map(t => { const as = asgOf(t.id); return html`<div class="trow" data-act="task" data-id="${t.id}"><div><div style="font-weight:600">${t.title}</div>
            <div class="tiny muted">${EQ.fmtMin(t.minutes)}${t.kind !== 'regular' ? ' · ' + ({ periodica: 'periódica', parcial: 'parcial', esporadica: 'esporádica' })[t.kind] : ''}${!as.length ? ' · fora da escala' : ''}</div></div>
            <div class="who">${[...new Set(as.map(a => a.user_id))].map(uid => { const u = EQ.person(uid); const ds = as.filter(a => a.user_id === uid).map(a => EQ.WD_SHORT[a.weekday]); return html`<span class="pill" style="background:color-mix(in srgb, ${u.color} 16%, #fff)">${u.name.replace('Doméstica ', '')} ${ds.length === 5 ? 'seg–sex' : ds.join(' ')}</span>`; })}</div></div>`; })
          : html`<p class="muted small" style="margin-top:8px">Nenhuma tarefa.</p>`}
          <button class="add-brick" style="margin-top:10px;width:100%" data-act="task" data-room="${r.id}">+ Tarefa em ${r.name}</button></div>`;
      })}</div>`)}`.__raw;
    Object.assign(EQ.acts, {
      task: el => EQ.taskSheet(el.dataset.id ? cat.tasks.find(t => t.id === +el.dataset.id) : null, cat, () => EQ.render(), el.dataset.room ? { room_id: +el.dataset.room } : {}),
      room: el => roomSheet(el.dataset.id ? cat.rooms.find(r => r.id === +el.dataset.id) : null, areas),
    });
  }, M);

  /** Folha de tarefa: nome, cômodo, tempo, tipo, observações e onde está na escala. */
  EQ.taskSheet = (t, cat, after, preset = {}) => {
    const isNew = !t;
    t = t || { title: '', minutes: 30, kind: 'regular', notes: '', room_id: preset.room_id || cat.rooms[0]?.id };
    const as = isNew ? [] : cat.assignments.filter(a => a.task_id === t.id);
    const s = sheet(html`<h2>${isNew ? 'Nova tarefa' : 'Editar tarefa'}</h2><p class="sub">${isNew ? 'Nome, cômodo e tempo. Depois é só colocar na escala.' : 'Mudou a rotina, muda a peça. O total do dia se ajusta sozinho.'}</p>
      <div class="stack">
        <label class="field"><span>Nome</span><input class="input" name="title" maxlength="120" value="${t.title}" placeholder="Ex.: Regar as plantas"></label>
        <div class="grid2"><label class="field"><span>Cômodo</span><select class="input" name="room_id">${cat.rooms.map(r => html`<option value="${r.id}" ${r.id === t.room_id ? raw('selected') : ''}>${r.name}</option>`)}</select></label>
        <label class="field"><span>Tempo estimado (min)</span><input class="input" type="number" name="minutes" min="5" max="600" step="5" value="${t.minutes}"></label></div>
        <label class="field"><span>Tipo</span><select class="input" name="kind">${[['regular', 'Regular'], ['periodica', 'Periódica (quinzenal, mensal)'], ['esporadica', 'Esporádica'], ['parcial', 'Parcial (dividida entre pessoas)']].map(([v, l]) => html`<option value="${v}" ${t.kind === v ? raw('selected') : ''}>${l}</option>`)}</select></label>
        <label class="field"><span>Como fazer (opcional)</span><textarea class="input" name="notes" maxlength="2000" rows="3" placeholder="O padrão esperado, produtos, cuidados.">${t.notes || ''}</textarea></label>
        ${!isNew ? html`<div><b class="small">Na escala</b><div class="row" style="margin-top:6px">${as.length ? as.map(a => html`<span class="pill">${EQ.person(a.user_id).name.replace('Doméstica ', '')} · ${EQ.WD_SHORT[a.weekday]}${a.freq !== 'semanal' ? ' · ' + a.freq : ''}${a.share_pct < 100 ? ` · ${a.share_pct}%` : ''}</span>`) : html`<span class="muted small">Fora da escala. Coloque pela tela Semana, em "Escala".</span>`}</div></div>` : ''}
        ${isNew ? html`<div class="grid2"><label class="field"><span>Já colocar na escala de</span><select class="input" name="user_id"><option value="">Ninguém por enquanto</option>${EQ.colabs().map(c => html`<option value="${c.id}" ${c.id === preset.user_id ? raw('selected') : ''}>${c.name}</option>`)}</select></label>
          <label class="field"><span>Dia</span><select class="input" name="weekday">${[1, 2, 3, 4, 5, 6, 7].map(w => html`<option value="${w}" ${w === (preset.weekday || 1) ? raw('selected') : ''}>${EQ.WD_LONG[w]}</option>`)}</select></label></div>` : ''}
        <p class="err"></p></div>
      <div class="actions">${!isNew ? html`<button class="btn ghost" data-rm style="color:var(--warn)">Remover</button>` : html`<button class="btn ghost" data-close>Cancelar</button>`}<button class="btn" data-ok>Salvar</button></div>`);
    s.el.querySelector('[data-rm]')?.addEventListener('click', async () => {
      if (!await EQ.confirm('Remover tarefa?', `"${t.title}" sai do catálogo e da escala. Dá para desfazer no histórico.`, 'Remover', true)) return;
      try { await post('task_delete', { id: t.id }); s.close(); toast('Tarefa removida.'); after(); } catch (e) { EQ.fail(e); }
    });
    s.el.querySelector('[data-ok]').onclick = async () => {
      const f = EQ.formData(s.el);
      try {
        const r = await post('task_save', { id: t.id, ...f });
        if (isNew && f.user_id) await post('assign_save', { task_id: r.id, user_id: f.user_id, weekday: f.weekday, freq: f.kind === 'periodica' ? 'mensal' : 'semanal', template_id: preset.template_id });
        s.close(); toast(isNew ? 'Tarefa criada.' : 'Tarefa salva.'); after();
      } catch (e) { s.el.querySelector('.err').textContent = e.message; }
    };
  };

  function roomSheet(r, areas) {
    const isNew = !r;
    const s = sheet(html`<h2>${isNew ? 'Novo cômodo' : r.name}</h2><p class="sub">${isNew ? 'Pode ser um cômodo ou uma parte dele.' : 'Renomeie, mude de área ou gere outra etiqueta.'}</p>
      <div class="stack"><label class="field"><span>Nome</span><input class="input" name="name" maxlength="80" value="${r?.name || ''}"></label>
      <label class="field"><span>Área</span><input class="input" name="area" maxlength="40" list="areas" value="${r?.area || areas[0] || '1º andar'}"><datalist id="areas">${areas.map(a => html`<option value="${a}">`)}</datalist></label>
      ${!isNew ? html`<div class="card" style="background:var(--paper)"><b class="small">Etiqueta NFC e QR</b><p class="tiny muted" style="word-break:break-all;margin-top:4px">${location.origin}${EQ.base}#/t/${r.nfc_code}</p>
        <div class="row" style="margin-top:8px"><a class="btn sm soft" href="#/etiquetas" data-close>Ver etiqueta</a><button class="btn sm ghost" data-code>Gerar código novo</button></div></div>` : ''}
      <p class="err"></p></div>
      <div class="actions">${!isNew ? html`<button class="btn ghost" data-rm style="color:var(--warn)">Remover</button>` : html`<button class="btn ghost" data-close>Cancelar</button>`}<button class="btn" data-ok>Salvar</button></div>`);
    s.el.querySelector('[data-code]')?.addEventListener('click', async () => {
      if (!await EQ.confirm('Gerar código novo?', 'A etiqueta atual deixa de funcionar. Use se ela foi perdida ou copiada.', 'Gerar')) return;
      try { await post('room_newcode', { id: r.id }); toast('Código novo gerado. Grave a etiqueta de novo.'); s.close(); EQ.render(); } catch (e) { EQ.fail(e); }
    });
    s.el.querySelector('[data-rm]')?.addEventListener('click', async () => {
      try { await post('room_remove', { id: r.id }); s.close(); toast('Cômodo removido.'); EQ.render(); } catch (e) { s.el.querySelector('.err').textContent = e.message; }
    });
    s.el.querySelector('[data-ok]').onclick = async () => {
      try { await post('room_save', { id: r?.id, ...EQ.formData(s.el) }); s.close(); toast('Cômodo salvo.'); EQ.render(); } catch (e) { s.el.querySelector('.err').textContent = e.message; }
    };
  }

  /* ======================= ETIQUETAS ======================= */
  const loadQR = () => window.qrcode ? Promise.resolve() : new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js'; s.onload = ok; s.onerror = no; document.head.append(s);
  });
  route('/etiquetas', async main => {
    const [cat] = await Promise.all([api('catalog'), loadQR()]);
    const url = r => `${location.origin}${EQ.base}#/t/${r.nfc_code}`;
    const svg = text => { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); };
    main.innerHTML = html`<div class="top"><div><h1>Etiquetas NFC</h1><p>Grave o endereço de cada cômodo na etiqueta NFC e cole o QR ao lado, de reserva.</p></div>
      <button class="btn" onclick="print()">${icon('print')}Imprimir QR codes</button></div>
      <details class="card no-print" style="margin-bottom:16px"><summary style="cursor:pointer;font-weight:700">Como gravar as etiquetas (Android)</summary>
        <ol class="small" style="margin:10px 0 0 18px;display:grid;gap:6px">
          <li>Instale um app gravador de NFC, como o NFC Tools.</li>
          <li>Em "Escrever", adicione um registro do tipo URL e cole o endereço do cômodo (botão "Copiar" abaixo).</li>
          <li>Encoste a etiqueta NTAG215 no celular para gravar. Teste lendo de novo.</li>
          <li>Proteja com senha de gravação no próprio app, para ninguém regravar.</li>
          <li>Em superfície de metal, use etiqueta anti-metal. Perto da piscina, a versão à prova d'água.</li></ol>
        <p class="tiny muted" style="margin-top:8px">Com o app Android nativo, a etiqueta passa a abrir o EqLar direto. Por enquanto ela abre esta página no navegador do celular.</p></details>
      <div class="tags">${cat.rooms.map(r => html`<div class="tag">${raw(svg(url(r)))}<b>${r.name}</b><small>${r.area}</small>
        <button class="btn sm soft no-print" data-act="copy" data-url="${url(r)}">Copiar endereço</button></div>`)}</div>`.__raw;
    EQ.acts.copy = async el => { try { await navigator.clipboard.writeText(el.dataset.url); toast('Endereço copiado.'); } catch { prompt('Copie o endereço:', el.dataset.url); } };
  }, M);

  /* ======================= EQUIPE ======================= */
  route('/equipe', async main => {
    const { users } = await api('users');
    const ROLE = { admin: 'Administrador', gestao: 'Gestão', colab: 'Colaboradora' };
    main.innerHTML = html`<div class="top"><div><h1>Equipe</h1><p>Quem trabalha na casa e quem acompanha pela gestão.</p></div><button class="btn" data-act="user">${icon('plus')}Pessoa</button></div>
      <div class="list">${users.map(u => html`<div class="rev" style="cursor:pointer;${!u.active ? 'opacity:.5' : ''}" data-act="user" data-id="${u.id}">${EQ.avatar(u)}
        <div><div class="t">${u.name}</div><div class="meta">${ROLE[u.role]} · usuário ${u.login}${u.role === 'colab' ? ` · ${u.shift_start || '?'} às ${u.shift_end || '?'} · limite ${EQ.fmtMin(u.cap_minutes)} · ${u.workdays.map(w => EQ.WD_SHORT[w]).join(' ')}` : ''}${!u.active ? ' · desativada' : ''}</div></div>
        <div class="acts">${u.must_change ? html`<span class="pill hold">Senha provisória</span>` : ''}</div></div>`)}</div>
      <p class="muted small" style="margin-top:12px">A babá fica de fora do sistema. Turno e limite de horas valem para as colaboradoras.</p>`.__raw;
    EQ.acts.user = el => userSheet(el.dataset.id ? users.find(u => u.id === +el.dataset.id) : null);

    function userSheet(u) {
      const isNew = !u;
      u = u || { name: '', login: '', role: 'colab', color: '#2F8A5B', shift_start: '08:00', shift_end: '17:00', cap_minutes: 420, workdays: [1, 2, 3, 4, 5], active: 1 };
      const s = sheet(html`<h2>${isNew ? 'Nova pessoa' : u.name}</h2><p class="sub">${isNew ? 'Uma senha provisória é criada. A pessoa troca no primeiro acesso.' : ROLE[u.role]}</p>
        <div class="stack">
          <div class="grid2"><label class="field"><span>Nome</span><input class="input" name="name" maxlength="80" value="${u.name}"></label>
          <label class="field"><span>Usuário (para entrar)</span><input class="input" name="login" maxlength="40" value="${u.login}" autocapitalize="none" spellcheck="false"></label></div>
          ${u.role !== 'admin' ? html`<label class="field"><span>Acesso</span><select class="input" name="role"><option value="colab" ${u.role === 'colab' ? raw('selected') : ''}>Colaboradora (tarefas, ponto, conversa)</option><option value="gestao" ${u.role === 'gestao' ? raw('selected') : ''}>Gestão (tudo)</option></select></label>` : ''}
          <div data-colab class="stack">
            <div class="grid2"><label class="field"><span>Início do turno</span><input class="input" type="time" name="shift_start" value="${u.shift_start || ''}"></label>
            <label class="field"><span>Fim do turno</span><input class="input" type="time" name="shift_end" value="${u.shift_end || ''}"></label></div>
            <label class="field"><span>Limite de tarefas por dia (horas)</span><input class="input" type="number" name="cap_h" min="1" max="12" step="0.25" value="${u.cap_minutes / 60}"><small>O turno menos o intervalo. Ex.: 6h às 14h com 1h de intervalo = 7h.</small></label>
            <div class="field"><span>Dias de trabalho</span><div class="chips">${[1, 2, 3, 4, 5, 6, 7].map(w => html`<button type="button" class="chip" data-wd="${w}" aria-pressed="${u.workdays.includes(w)}">${EQ.WD_SHORT[w]}</button>`)}</div></div>
          </div>
          <label class="field"><span>Cor</span><input type="color" name="color" value="${u.color}" style="width:64px;height:40px;border:0;background:none"></label>
          ${!isNew ? html`<label class="row"><input type="checkbox" name="active" ${u.active ? raw('checked') : ''}> Acesso ativo</label>` : ''}
          <div id="pwBox"></div><p class="err"></p></div>
        <div class="actions">${!isNew ? html`<button class="btn ghost" data-reset>Nova senha provisória</button>` : html`<button class="btn ghost" data-close>Cancelar</button>`}<button class="btn" data-ok>Salvar</button></div>`);
      const roleSel = s.el.querySelector('[name=role]');
      const syncRole = () => s.el.querySelector('[data-colab]').style.display = (roleSel ? roleSel.value : u.role) === 'colab' ? '' : 'none';
      roleSel && (roleSel.onchange = syncRole); syncRole();
      s.el.querySelectorAll('[data-wd]').forEach(b => b.onclick = () => b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'));
      const showPw = (name, login, pw) => s.el.querySelector('#pwBox').innerHTML = html`<div class="okbox">Senha provisória de ${name}: <b style="font-size:18px;letter-spacing:.05em">${pw}</b><br>Usuário: <b>${login}</b>. Ela aparece só agora. Passe para a pessoa pessoalmente.</div>`.__raw;
      s.el.querySelector('[data-reset]')?.addEventListener('click', async () => {
        try { const r = await post('user_reset', { id: u.id }); showPw(u.name, u.login, r.temp_password); } catch (e) { EQ.fail(e); }
      });
      s.el.querySelector('[data-ok]').onclick = async () => {
        const f = EQ.formData(s.el);
        const body = { id: u.id, ...f, role: f.role || u.role, cap_minutes: Math.round(+f.cap_h * 60), workdays: [...s.el.querySelectorAll('[data-wd][aria-pressed=true]')].map(b => +b.dataset.wd), active: isNew ? 1 : f.active ? 1 : 0 };
        try {
          const r = await post('user_save', body);
          await EQ.loadMe();
          if (r.temp_password) { showPw(f.name, f.login.toLowerCase(), r.temp_password); s.el.querySelector('[data-ok]').outerHTML = '<button class="btn" data-close>Pronto</button>'; EQ.render(); }
          else { s.close(); toast('Salvo.'); EQ.render(); }
        } catch (e) { s.el.querySelector('.err').textContent = e.message; }
      };
    }
  }, M);

  /* ======================= PONTO (gestão) ======================= */
  EQ.managerPonto = async (main, q) => {
    const colabs = EQ.colabs();
    const uid = +q.pessoa || colabs[0]?.id;
    const month = q.month || EQ.boot.today.slice(0, 7);
    if (!uid) { main.innerHTML = '<div class="empty">Nenhuma colaboradora cadastrada.</div>'; return; }
    const d = await api('ponto', { params: { user_id: uid, month } });
    const go = (p, m) => EQ.go(`#/ponto?pessoa=${p}&month=${m}`);
    main.innerHTML = html`<div class="top"><div><h1>Ponto</h1><p>Espelho do mês. O intervalo de 1 hora fica pré-anotado, como permite a LC 150.</p></div>
      <button class="btn" data-act="manual">${icon('plus')}Ajuste manual</button></div>
      <div class="row" style="margin-bottom:14px"><div class="tabs">${colabs.map(c => html`<button aria-pressed="${c.id === uid}" data-act="who" data-id="${c.id}">${c.name}</button>`)}</div>
        <div class="date-nav"><button class="icon-btn" data-act="m" data-d="-1" aria-label="Mês anterior">${icon('left')}</button><b>${EQ.MONTHS[+month.slice(5) - 1]} ${month.slice(0, 4)}</b><button class="icon-btn" data-act="m" data-d="1" aria-label="Próximo mês">${icon('right')}</button></div></div>
      ${!EQ.boot.house.lat ? html`<p class="warnbox" style="margin-bottom:14px">O centro da casa ainda não foi marcado. Sem ele, ninguém consegue registrar o ponto. <a class="link" href="#/ajustes">Marcar no mapa</a></p>` : ''}
      ${EQ.mirror(d, { manager: true })}
      <p class="muted small" style="margin-top:10px">Ajustes manuais ficam marcados com o motivo e pedem um novo aceite da colaboradora.</p>`.__raw;
    Object.assign(EQ.acts, {
      who: el => go(el.dataset.id, month),
      m: el => { const dt = EQ.D(month + '-01'); dt.setMonth(dt.getMonth() + +el.dataset.d); go(uid, EQ.ymd(dt).slice(0, 7)); },
      punches: el => {
        const day = d.days.find(x => x.date === el.dataset.date);
        const s = sheet(html`<h2>${EQ.longDate(day.date)}</h2><p class="sub">${d.user.name}</p><div class="list">${day.punches.map(p => html`<div class="rev" style="grid-template-columns:1fr auto">
          <div><div class="t">${p.kind === 'entrada' ? 'Entrada' : 'Saída'} ${EQ.hm(p.at)}</div><div class="meta">${p.source === 'manual' ? 'Ajuste manual: ' + (p.reason || '') : p.source === 'offline' ? 'Registrado sem internet' : `No app, a ${p.distance_m} m do centro`}</div></div>
          <button class="btn sm ghost" data-void="${p.id}">Anular</button></div>`)}</div><div class="actions"><button class="btn ghost" data-close>Fechar</button></div>`);
        s.el.querySelectorAll('[data-void]').forEach(b => b.onclick = async () => {
          const reason = prompt('Motivo da anulação:'); if (reason === null) return;
          try { await post('punch_void', { id: +b.dataset.void, reason }); s.close(); toast('Registro anulado.'); EQ.render(); } catch (e) { EQ.fail(e); }
        });
      },
      manual: () => {
        const s = sheet(html`<h2>Ajuste manual</h2><p class="sub">Para quando a colaboradora esqueceu de marcar. Fica registrado com o motivo.</p><div class="stack">
          <div class="grid2"><label class="field"><span>Pessoa</span><select class="input" name="user_id">${colabs.map(c => html`<option value="${c.id}" ${c.id === uid ? raw('selected') : ''}>${c.name}</option>`)}</select></label>
          <label class="field"><span>Tipo</span><select class="input" name="kind"><option value="entrada">Entrada</option><option value="saida">Saída</option></select></label></div>
          <label class="field"><span>Data e hora</span><input class="input" type="datetime-local" name="at" value="${EQ.boot.today}T${EQ.boot.now}"></label>
          <label class="field"><span>Motivo</span><input class="input" name="reason" maxlength="200" placeholder="Ex.: esqueceu de marcar a saída, avisou pela conversa."></label>
          <p class="err"></p></div><div class="actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" data-ok>Salvar ajuste</button></div>`);
        s.el.querySelector('[data-ok]').onclick = async () => {
          try { await post('punch_manual', EQ.formData(s.el)); s.close(); toast('Ajuste salvo.'); EQ.render(); } catch (e) { s.el.querySelector('.err').textContent = e.message; }
        };
      },
    });
  };
})();
