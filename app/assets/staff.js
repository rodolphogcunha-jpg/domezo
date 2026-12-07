/* EqLar · telas da colaboradora: hoje, etiqueta NFC, ponto e manual */
'use strict';
(() => {
  const { html, raw, icon, api, post, toast, sheet, route } = EQ;
  const $ = s => document.querySelector(s);

  const STATUS = {
    feita: ['Feita', 'ok'], aprovada: ['Conferida', 'ok'], nao_feita: ['Não deu', 'warn'], devolvida: ['Devolvida', 'warn'],
    pendente: ['', ''], prevista: ['Prevista', ''],
  };
  EQ.STATUS = STATUS;
  const SOURCE = { extra: ['Extra', 'b'], devolvida: ['Refazer', 'warn'], realocada: ['Remanejada', 'hold'] };
  const KIND = { periodica: 'Periódica', parcial: 'Parcial', esporadica: 'Esporádica' };

  function taskRow(t, { nfc = false, readonly = false } = {}) {
    const done = ['feita', 'aprovada'].includes(t.status), nd = ['nao_feita'].includes(t.status);
    const locked = readonly || !!t.reviewed_at;
    const meta = [
      html`<span class="num">${EQ.fmtMin(t.eff_minutes)}</span>`,
      t.share_pct < 100 ? html`<span class="pill">${t.share_pct}% da tarefa</span>` : '',
      SOURCE[t.source] ? html`<span class="pill ${SOURCE[t.source][1]}">${SOURCE[t.source][0]}</span>` : '',
      KIND[t.kind] && t.source === 'escala' ? html`<span class="pill">${KIND[t.kind]}</span>` : '',
      t.status === 'aprovada' ? html`<span class="pill ok">Conferida</span>` : '',
      t.status === 'devolvida' ? html`<span class="pill warn">Devolvida, refazer no próximo dia</span>` : '',
      nd ? html`<span class="pill warn">Não deu: ${EQ.state.reasons?.[t.reason] || t.reason}${t.reason_text ? ' · ' + t.reason_text : ''}</span>` : '',
    ];
    const noteCls = t.source === 'devolvida' || t.status === 'devolvida' ? '' : 'info';
    return html`<div class="task ${done ? 'done' : ''} ${nd ? 'notdone' : ''}" data-id="${t.id}">
      <button class="check" ${locked ? raw('disabled') : ''} data-act="${done || nd ? 'undo' : 'done'}" data-id="${t.id}" data-via="${nfc ? 'nfc' : 'app'}" aria-label="${done ? 'Desmarcar' : 'Marcar como feita'}: ${t.title}">${icon(nd ? 'x' : 'check')}</button>
      <div><div class="t">${t.title}</div><div class="meta">${meta}</div>
        ${t.manager_note ? html`<div class="mnote ${noteCls}"><b>Gestão:</b> ${t.manager_note}</div>` : ''}
        ${t.notes && !done ? html`<div class="tiny muted" style="margin-top:4px">${t.notes}</div>` : ''}</div>
      ${!done && !nd && !locked ? html`<button class="nd-btn" data-act="notdone" data-id="${t.id}">Não deu</button>` : html`<span></span>`}
    </div>`;
  }
  EQ.taskRow = taskRow;

  function groupByRoom(tasks) {
    const g = new Map();
    tasks.forEach(t => { const k = t.room || 'Outras'; if (!g.has(k)) g.set(k, { room: k, room_id: t.room_id, tasks: [] }); g.get(k).tasks.push(t); });
    return [...g.values()];
  }
  EQ.groupByRoom = groupByRoom;

  /** Ações de marcar, desfazer e "não deu", compartilhadas por Hoje e NFC. */
  function taskActs(reload) {
    Object.assign(EQ.acts, {
      done: async el => {
        const row = el.closest('.task'); row.classList.add('done');
        try { await post('task_done', { id: +el.dataset.id, via: el.dataset.via }); reload(); }
        catch (e) { row.classList.remove('done'); EQ.fail(e); }
      },
      undo: async el => {
        try { await post('task_undo', { id: +el.dataset.id }); reload(); } catch (e) { EQ.fail(e); }
      },
      notdone: el => {
        const id = +el.dataset.id; let reason = null;
        const reasons = EQ.state.reasons || {};
        const s = sheet(html`<h2>Não deu para fazer</h2><p class="sub">Escolha o motivo. A gestão vê e ajusta a escala se precisar.</p>
          <div class="opts">${Object.entries(reasons).map(([k, v]) => html`<button class="opt" data-r="${k}" aria-pressed="false">${v}</button>`)}</div>
          <label class="field" style="margin-top:12px"><span>Quer contar mais? (opcional)</span><input class="input" name="text" maxlength="200" placeholder="Ex.: acabou o limpa-vidros"></label>
          <p class="err"></p>
          <div class="actions"><button class="btn ghost" data-close>Voltar</button><button class="btn" data-save disabled>Enviar</button></div>`);
        s.el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
          s.el.querySelectorAll('[data-r]').forEach(x => x.setAttribute('aria-pressed', x === b)); reason = b.dataset.r; s.el.querySelector('[data-save]').disabled = false;
        });
        s.el.querySelector('[data-save]').onclick = async () => {
          try { await post('task_notdone', { id, reason, text: s.el.querySelector('[name=text]').value }); s.close(); reload(); }
          catch (e) { s.el.querySelector('.err').textContent = e.message; }
        };
      },
    });
  }
  EQ.taskActs = taskActs;

  /* ---------- Hoje ---------- */
  route('/hoje', async (main, q) => {
    const load = async () => {
      const d = await api('day', { params: { date: EQ.boot.today } });
      EQ.state.reasons = d.reasons;
      const tasks = d.tasks;
      const doneN = tasks.filter(t => ['feita', 'aprovada', 'nao_feita'].includes(t.status)).length;
      const pending = tasks.filter(t => t.status === 'pendente').length;
      const pct = tasks.length ? Math.round(doneN / tasks.length * 100) : 0;
      const parts = EQ.me.name.trim().split(/\s+/); const first = parts.length > 1 && parts[parts.length - 1].length === 1 ? EQ.me.name : parts[0];
      const ent = d.punches.filter(p => p.kind === 'entrada').pop(), sai = d.punches.filter(p => p.kind === 'saida').pop();
      const nextKind = !ent || (sai && sai.at > ent.at) ? 'entrada' : 'saida';
      main.innerHTML = html`
        <div class="hello"><p>${EQ.longDate(d.date)}</p><h1>Olá, ${first}.</h1></div>
        <a class="clock" href="#/ponto" style="margin-top:14px;text-decoration:none">
          <div><small>Ponto de hoje</small><b>${ent ? `Entrada ${EQ.hm(ent.at)}` : 'Sem entrada ainda'}${sai && sai.at > ent?.at ? ` · Saída ${EQ.hm(sai.at)}` : ''}</b></div>
          <span class="btn sm a">${nextKind === 'entrada' ? 'Registrar entrada' : 'Registrar saída'}</span></a>
        ${d.notes.map(n => html`<div class="note" style="margin-top:12px"><small>Recado de ${n.author}</small><div>${n.body}</div></div>`)}
        <div class="card" style="margin-top:12px">
          <div class="row" style="justify-content:space-between"><b>${doneN} de ${tasks.length} tarefas</b><span class="muted small num">${EQ.fmtMin(d.load)} de ${EQ.fmtMin(d.cap)}</span></div>
          <div class="progress" style="margin-top:10px"><i style="width:${pct}%"></i></div>
        </div>
        <div style="margin-top:16px" id="rooms">
          ${tasks.length ? groupByRoom(tasks).map(g => {
            const pend = g.tasks.filter(t => t.status === 'pendente').length;
            return html`<section class="room"><div class="room-h"><h3>${g.room}</h3>
              ${pend > 1 ? html`<button class="btn sm soft" data-act="roomdone" data-room="${g.room_id}" data-name="${g.room}">Tudo feito aqui</button>` : ''}</div>
              ${g.tasks.map(t => taskRow(t))}</section>`;
          }) : html`<div class="empty">Nenhuma tarefa para hoje. Bom descanso!</div>`}
        </div>
        ${pending ? html`<div class="done-all"><button class="btn lg ok" data-act="alldone">${icon('check')}Tudo feito (${pending})</button></div>` : ''}
        ${d.closed && pending ? html`<p class="warnbox" style="margin-top:12px">O dia já fechou. O que ficou sem marcar conta como não feito.</p>` : ''}`.__raw;
    };
    taskActs(load);
    Object.assign(EQ.acts, {
      roomdone: async el => {
        try { const r = await post('all_done', { date: EQ.boot.today, room_id: +el.dataset.room }); toast(`${el.dataset.name}: ${r.updated} marcadas.`); load(); } catch (e) { EQ.fail(e); }
      },
      alldone: async () => {
        if (!await EQ.confirm('Tudo feito?', 'Todas as tarefas pendentes de hoje serão marcadas como feitas. A gestão confere depois.', 'Marcar tudo')) return;
        try { const r = await post('all_done', { date: EQ.boot.today }); toast(`${r.updated} tarefas marcadas.`); load(); } catch (e) { EQ.fail(e); }
      },
    });
    await load();
  });

  /* ---------- etiqueta NFC / QR do cômodo ---------- */
  route('/t/:code', async (main, code) => {
    const load = async () => {
      const d = await api('nfc', { params: { code } });
      const pend = d.tasks.filter(t => t.status === 'pendente').length;
      main.innerHTML = html`
        <div class="nfc-hero" style="margin-top:8px"><small>${d.room.area} · etiqueta lida às ${new Date().toTimeString().slice(0, 5)}</small><h1>${d.room.name}</h1>
          <span style="color:#B7C2C2">${d.tasks.length ? `${d.tasks.length} ${d.tasks.length > 1 ? 'tarefas suas' : 'tarefa sua'} aqui hoje` : 'Nenhuma tarefa sua aqui hoje'}</span></div>
        <div style="margin-top:14px">${d.tasks.length ? html`<section class="room">${d.tasks.map(t => taskRow(t, { nfc: true }))}</section>` : html`<div class="empty">${d.others ? 'As tarefas deste cômodo hoje são de outra pessoa.' : 'Nada programado para este cômodo hoje.'}</div>`}</div>
        ${pend ? html`<div class="done-all"><button class="btn lg ok" data-act="nfcall" data-room="${d.room.id}">${icon('check')}Concluir tudo</button></div>` : ''}
        ${d.visits.length ? html`<div class="section"><h3 style="margin-bottom:8px">Passagens hoje</h3><div class="list">${d.visits.map(v => html`<div class="rev" style="grid-template-columns:1fr auto"><span>${v.name}</span><span class="muted num">${EQ.hm(v.at)}</span></div>`)}</div></div>` : ''}
        <p style="margin-top:18px"><a class="link" href="#/hoje">Ver todas as tarefas de hoje</a></p>`.__raw;
    };
    EQ.state.reasons = EQ.state.reasons || (await api('day', { params: { date: EQ.boot.today } })).reasons;
    taskActs(load);
    EQ.acts.nfcall = async el => {
      try { const r = await post('all_done', { date: EQ.boot.today, room_id: +el.dataset.room, via: 'nfc' }); toast(`Concluído: ${r.updated}.`); load(); } catch (e) { EQ.fail(e); }
    };
    await load();
  }, { nav: '/hoje' });

  /* ---------- ponto ---------- */
  const QKEY = 'eqlar.punchQueue';
  const readQ = () => { try { return JSON.parse(localStorage.getItem(QKEY) || '[]'); } catch { return []; } };
  const writeQ = q => { try { localStorage.setItem(QKEY, JSON.stringify(q)); } catch { } };
  EQ.flushPunches = async () => {
    const q = readQ(); if (!q.length || !EQ.me) return;
    const rest = [];
    for (const p of q) {
      try { await post('punch', p); toast('Ponto guardado sem internet foi enviado.'); }
      catch (e) { if (e.offline) rest.push(p); else toast(e.message, true); }
    }
    writeQ(rest);
  };

  const distance = (a, b, c, d) => {
    const R = 6371000, r = x => x * Math.PI / 180;
    const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  };

  function mirror(d, { manager = false } = {}) {
    return html`<div class="table-wrap"><table class="mirror"><thead><tr><th>Dia</th><th>Entrada</th><th>Intervalo</th><th>Saída</th><th>Horas</th><th>Extra</th>${manager ? raw('<th></th>') : ''}</tr></thead><tbody>
      ${d.days.filter(x => !x.future || x.punches.length).map(x => {
        const miss = x.expected && !x.future && (!x.in || !x.out) && x.date < EQ.boot.today && x.date >= EQ.boot.house.start_date;
        const manual = x.punches.some(p => p.source === 'manual'), off = x.punches.some(p => p.source === 'offline');
        return html`<tr class="${!x.expected && !x.punches.length ? 'off' : ''} ${miss ? 'miss' : ''}">
          <td>${EQ.WD_SHORT[x.weekday]} ${EQ.shortDate(x.date)}</td><td>${x.in || '–'}</td><td class="muted">${x.break || '–'}</td><td>${x.out || '–'}</td>
          <td>${x.worked ? EQ.fmtMin(x.worked) : '–'}</td><td>${x.extra ? EQ.fmtMin(x.extra) : ''}</td>
          ${manager ? html`<td>${manual ? html`<span class="pill hold" title="${x.punches.filter(p => p.reason).map(p => p.reason).join('; ')}">Ajuste</span>` : ''} ${off ? html`<span class="pill">Sem internet</span>` : ''}
            ${x.punches.length ? html`<button class="link small" data-act="punches" data-date="${x.date}">ver</button>` : ''}</td>` : ''}</tr>`;
      })}</tbody></table></div>
      <div class="row" style="justify-content:space-between;margin-top:12px"><b>Total do mês: ${EQ.fmtMin(d.total)}${d.extra ? ` · extras ${EQ.fmtMin(d.extra)}` : ''}</b>
      ${d.accepted_at ? html`<span class="pill ok">Aceito em ${EQ.shortDate(d.accepted_at.slice(0, 10))} às ${EQ.hm(d.accepted_at)}</span>` : html`<span class="pill">Sem aceite</span>`}</div>`;
  }
  EQ.mirror = mirror;

  route('/ponto', async (main, q) => {
    if (EQ.isManager()) return EQ.managerPonto(main, q);
    const month = q.month || EQ.boot.today.slice(0, 7);
    const house = EQ.boot.house;
    const st = await api('punch_state');
    const d = await api('ponto', { params: { month } });
    let pos = null, watch = null;
    main.innerHTML = html`<div class="top"><div><h1>Ponto</h1><p>Entrada e saída. O intervalo de 1 hora já fica anotado.</p></div></div>
      <section class="punch">
        <div><small>Distância da casa</small><div class="dist" id="dist">…</div><small id="gpsNote">Procurando sua localização</small></div>
        <button class="btn lg" id="punchBtn" disabled>${st.next === 'entrada' ? 'Registrar entrada' : 'Registrar saída'}</button>
        ${st.today.length ? html`<div class="row">${st.today.map(p => html`<span class="pill" style="background:#3A4649;color:#fff">${p.kind === 'entrada' ? 'Entrada' : 'Saída'} ${EQ.hm(p.at)}</span>`)}</div>` : ''}
      </section>
      ${!house.lat ? html`<p class="warnbox" style="margin-top:12px">A gestão ainda não marcou o centro da casa. O ponto fica liberado assim que isso for feito.</p>` : ''}
      <div class="section"><div class="section-h"><h2>Espelho de ${EQ.MONTHS[+month.slice(5) - 1]}</h2>
        <div class="row"><button class="icon-btn" data-act="m" data-d="-1" aria-label="Mês anterior">${icon('left')}</button><button class="icon-btn" data-act="m" data-d="1" aria-label="Próximo mês">${icon('right')}</button></div></div>
        ${mirror(d)}
        ${!d.accepted_at && d.can_accept ? html`<button class="btn ok" style="margin-top:12px" data-act="accept">Conferi e aceito o espelho de ${EQ.MONTHS[+month.slice(5) - 1]}</button>` : ''}
      </div>`.__raw;
    const btn = $('#punchBtn'), dist = $('#dist'), note = $('#gpsNote');
    const update = () => {
      if (!pos) return;
      if (!house.lat) { dist.textContent = '–'; note.textContent = 'Centro da casa não definido'; return; }
      const m = Math.round(distance(house.lat, house.lng, pos.coords.latitude, pos.coords.longitude));
      const acc = Math.round(pos.coords.accuracy);
      dist.textContent = m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : m + ' m';
      const inside = m <= house.radius, good = acc <= 60;
      note.textContent = !good ? `Sinal fraco (±${acc} m). Vá para perto de uma janela.` : inside ? `Dentro da área (±${acc} m)` : `Fora da área. O ponto libera a menos de ${house.radius} m.`;
      btn.disabled = !(inside && good);
    };
    if ('geolocation' in navigator) {
      watch = navigator.geolocation.watchPosition(p => { pos = p; update(); },
        err => { note.textContent = err.code === 1 ? 'Permita o acesso à localização para registrar o ponto.' : 'Não foi possível ler a localização.'; dist.textContent = '–'; },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
      EQ.cleanup = () => navigator.geolocation.clearWatch(watch);
    } else note.textContent = 'Este aparelho não informa a localização.';
    btn.onclick = async () => {
      if (!pos) return;
      const payload = { kind: st.next, lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy, captured_at: new Date().toISOString() };
      btn.disabled = true;
      try { const r = await post('punch', payload); toast(`${r.kind === 'entrada' ? 'Entrada' : 'Saída'} registrada às ${EQ.hm(r.at)}.`); EQ.render(); }
      catch (e) {
        if (e.offline) { writeQ([...readQ(), payload]); toast('Sem internet. O registro foi guardado e será enviado depois.'); }
        else EQ.fail(e);
        btn.disabled = false;
      }
    };
    Object.assign(EQ.acts, {
      m: el => { const dt = EQ.D(month + '-01'); dt.setMonth(dt.getMonth() + +el.dataset.d); EQ.go('#/ponto?month=' + EQ.ymd(dt).slice(0, 7)); },
      accept: async () => {
        if (!await EQ.confirm('Aceitar o espelho?', 'Confira os dias e as horas. Se algo estiver errado, fale com a gestão antes de aceitar.', 'Aceito')) return;
        try { await post('punch_accept', { month }); toast('Espelho aceito.'); EQ.render(); } catch (e) { EQ.fail(e); }
      },
    });
  });

  /* ---------- manual ---------- */
  route('/manual', async main => {
    const d = await api('manual');
    if (!d.version) { main.innerHTML = '<div class="empty">O manual ainda não foi publicado.</div>'; return; }
    const v = d.version;
    const mgr = EQ.isManager();
    const paras = s => s.split(/\n+/).filter(Boolean).map(p => html`<p>${p}</p>`);
    main.innerHTML = html`<div class="top"><div><h1>Manual da casa</h1><p>Versão ${v.version}, publicada em ${EQ.shortDate(v.published_at.slice(0, 10))}.</p></div>
      ${mgr ? html`<button class="btn" data-act="edit">Editar e publicar nova versão</button>` : ''}</div>
      ${mgr && d.accepts ? html`<div class="card" style="margin-bottom:16px"><b>Aceites da versão ${v.version}</b><div class="row" style="margin-top:10px">
        ${d.accepts.map(a => html`<span class="pill ${a.accepted_at ? 'ok' : 'hold'}">${a.name}: ${a.accepted_at ? `aceitou ${EQ.shortDate(a.accepted_at.slice(0, 10))} às ${EQ.hm(a.accepted_at)}` : 'ainda não leu'}</span>`)}</div></div>` : ''}
      <div class="card">${v.sections.map(s => html`<section class="manual-ch"><h3>${s.title}</h3>${paras(s.body)}</section>`)}</div>
      ${!mgr && !d.accepted_at ? html`<div class="accept-bar"><span>Leia até o fim. O aceite fica registrado com data e hora.</span><button class="btn ok lg" data-act="accept">Li e aceito a versão ${v.version}</button></div>` : ''}
      ${!mgr && d.accepted_at ? html`<p class="okbox" style="margin-top:12px">Você aceitou a versão ${v.version} em ${EQ.shortDate(d.accepted_at.slice(0, 10))}, às ${EQ.hm(d.accepted_at)}.</p>` : ''}`.__raw;
    Object.assign(EQ.acts, {
      accept: async () => {
        try { await post('manual_accept', { version_id: v.id }); EQ.boot.manual_pending = null; toast('Aceite registrado.'); EQ.go('#/hoje'); } catch (e) { EQ.fail(e); }
      },
      edit: () => {
        const sections = v.sections.map(s => ({ ...s }));
        const draw = () => html`<h2>Nova versão do manual</h2><p class="sub">Ao publicar, cada colaboradora precisa ler e aceitar de novo.</p>
          <div class="stack" id="chs">${sections.map((s, i) => html`<div class="ch-edit"><div class="row" style="justify-content:space-between"><b>Capítulo ${i + 1}</b><button class="link small" data-rm="${i}">Remover</button></div>
            <input class="input" data-t="${i}" value="${s.title}" placeholder="Título"><textarea class="input" data-b="${i}" rows="5" placeholder="Um parágrafo por linha">${s.body}</textarea></div>`)}</div>
          <button class="btn ghost" style="margin-top:12px" data-add>${icon('plus')}Adicionar capítulo</button>
          <p class="err"></p><div class="actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" data-pub>Publicar versão ${v.version + 1}</button></div>`.__raw;
        const s = sheet('', { wide: true });
        const paint = () => {
          s.el.innerHTML = draw();
          s.el.querySelectorAll('[data-t]').forEach(i => i.oninput = () => sections[+i.dataset.t].title = i.value);
          s.el.querySelectorAll('[data-b]').forEach(i => i.oninput = () => sections[+i.dataset.b].body = i.value);
          s.el.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { sections.splice(+b.dataset.rm, 1); paint(); });
          s.el.querySelector('[data-add]').onclick = () => { sections.push({ title: '', body: '' }); paint(); };
          s.el.querySelector('[data-pub]').onclick = async () => {
            try { const r = await post('manual_publish', { sections }); s.close(); toast(`Versão ${r.version} publicada.`); EQ.render(); }
            catch (e) { s.el.querySelector('.err').textContent = e.message; }
          };
        };
        paint();
      },
    });
  });
})();
