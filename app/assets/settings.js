/* EqLar · ajustes da casa: centro no mapa, raio do ponto, modelos de semana e histórico */
'use strict';
(() => {
  const { html, raw, icon, api, post, toast, sheet, route } = EQ;
  const $ = s => document.querySelector(s);

  const loadLeaflet = () => window.L ? Promise.resolve() : new Promise((ok, no) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'; document.head.append(css);
    const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js'; s.onload = ok; s.onerror = no; document.head.append(s);
  });

  route('/ajustes', async main => {
    await EQ.loadMe();
    const h = EQ.boot.house;
    const [cat, hist] = await Promise.all([api('catalog'), api('history')]);
    main.innerHTML = html`<div class="top"><div><h1>Ajustes</h1><p>A casa, a cerca do ponto, os modelos de semana e o histórico de mudanças.</p></div></div>
      <div class="grid2" style="align-items:start;gap:20px">
        <section class="card stack">
          <h2>A casa</h2>
          <label class="field"><span>Nome da casa</span><input class="input" id="hname" maxlength="80" value="${h.name}"></label>
          <div class="field"><span>Centro da propriedade</span><small>Toque no mapa para marcar o centro. O ponto só libera dentro do círculo.</small></div>
          <div id="map"></div>
          <div class="row"><button class="btn sm soft" id="here">${icon('pin')}Usar minha localização agora</button><span class="small muted" id="coord">${h.lat ? `${h.lat.toFixed(5)}, ${h.lng.toFixed(5)}` : 'Ainda não marcado'}</span></div>
          <label class="field"><span>Raio do ponto: <b id="rv">${h.radius} m</b></span><input type="range" id="radius" min="30" max="500" step="10" value="${h.radius}"></label>
          <label class="field"><span>O dia fecha às</span><input class="input" type="time" id="close" value="${h.day_close}" style="max-width:160px"><small>Depois desse horário, o que não foi marcado conta como não feito.</small></label>
          <button class="btn" id="saveHouse">Salvar ajustes da casa</button>
        </section>
        <section class="stack">
          <div class="card"><div class="section-h"><h2>Modelos de semana</h2><button class="btn sm soft" data-act="tplnew">${icon('plus')}Modelo</button></div>
            <p class="muted small" style="margin:-4px 0 10px">Ex.: rotina normal, semana com visitas, férias da família. Só um fica em uso.</p>
            ${cat.templates.map(t => html`<div class="hist" style="padding:10px 0"><div><b>${t.name}</b> <span class="muted small">${t.n} peças</span>
              ${t.id === cat.active_template ? html` <span class="pill ok">Em uso</span>` : ''}</div>
              <div class="row">${t.id !== cat.active_template ? html`<button class="btn sm ok" data-act="tpluse" data-id="${t.id}">Usar</button>` : ''}
                <a class="btn sm ghost" href="#/semana?modo=escala&modelo=${t.id}">Editar</a>
                <button class="icon-btn" data-act="tplmore" data-id="${t.id}" aria-label="Mais opções">${icon('more')}</button></div></div>`)}</div>
          <div class="card" style="padding:0"><div style="padding:18px 18px 8px"><h2>Histórico de mudanças</h2><p class="muted small">Tudo o que mudou em cômodos, tarefas e escala. Errou? Desfaça.</p></div>
            <div style="max-height:520px;overflow:auto">${hist.items.length ? hist.items.map(c => html`<div class="hist ${c.undone ? 'undone' : ''}">
              <div><div class="s small" style="font-weight:600">${c.summary}</div><div class="tiny muted">${c.who} · ${EQ.shortDate(c.at.slice(0, 10))} ${EQ.hm(c.at)}${c.undone ? ' · desfeita' : ''}</div></div>
              ${!c.undone ? html`<button class="btn sm ghost" data-act="undo" data-id="${c.id}">Desfazer</button>` : html`<span></span>`}</div>`) : html`<div class="empty" style="margin:0 18px 18px">Nenhuma mudança ainda.</div>`}</div></div>
        </section></div>`.__raw;

    let lat = h.lat, lng = h.lng, map, marker, circle;
    const radius = $('#radius');
    try {
      await loadLeaflet();
      const start = lat ? [lat, lng] : [-23.55, -46.63];
      map = L.map('map', { scrollWheelZoom: false }).setView(start, lat ? 17 : 11);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map);
      const place = (a, b, zoom) => {
        lat = a; lng = b;
        if (!marker) { marker = L.marker([a, b]).addTo(map); circle = L.circle([a, b], { radius: +radius.value, color: '#E39A52', fillColor: '#E39A52', fillOpacity: .15, weight: 2 }).addTo(map); }
        marker.setLatLng([a, b]); circle.setLatLng([a, b]);
        if (zoom) map.setView([a, b], 17);
        $('#coord').textContent = `${a.toFixed(5)}, ${b.toFixed(5)}`;
      };
      if (lat) place(lat, lng);
      map.on('click', e => place(e.latlng.lat, e.latlng.lng));
      EQ.placeCenter = place;
    } catch { $('#map').innerHTML = '<div class="empty">O mapa não carregou. Use "Usar minha localização agora".</div>'; }
    radius.oninput = () => { $('#rv').textContent = radius.value + ' m'; circle && circle.setRadius(+radius.value); };
    $('#here').onclick = () => navigator.geolocation.getCurrentPosition(p => {
      if (EQ.placeCenter) EQ.placeCenter(p.coords.latitude, p.coords.longitude, true);
      else { lat = p.coords.latitude; lng = p.coords.longitude; $('#coord').textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}`; }
      toast(`Localização lida (±${Math.round(p.coords.accuracy)} m).`);
    }, () => toast('Permita o acesso à localização.', true), { enableHighAccuracy: true, timeout: 20000 });
    $('#saveHouse').onclick = async () => {
      try {
        await post('settings_save', { house_name: $('#hname').value, radius: +radius.value, day_close: $('#close').value, ...(lat ? { lat, lng } : {}) });
        await EQ.loadMe(); toast('Ajustes salvos.');
      } catch (e) { EQ.fail(e); }
    };

    Object.assign(EQ.acts, {
      undo: async el => { try { await post('undo', { id: +el.dataset.id }); toast('Mudança desfeita.'); EQ.render(); } catch (e) { EQ.fail(e); } },
      tpluse: async el => {
        const t = cat.templates.find(x => x.id === +el.dataset.id);
        if (!await EQ.confirm(`Usar "${t.name}"?`, 'A escala das próximas listas passa a seguir este modelo. O que já foi marcado hoje não muda.', 'Usar este modelo')) return;
        try { await post('template_activate', { id: t.id }); toast(`"${t.name}" em uso.`); EQ.render(); } catch (e) { EQ.fail(e); }
      },
      tplnew: () => tplSheet(null),
      tplmore: el => tplSheet(cat.templates.find(x => x.id === +el.dataset.id)),
    });

    function tplSheet(t) {
      const s = sheet(html`<h2>${t ? t.name : 'Novo modelo de semana'}</h2><p class="sub">${t ? 'Renomeie ou remova.' : 'Comece copiando um modelo que já existe e mude só o que for diferente.'}</p>
        <div class="stack"><label class="field"><span>Nome</span><input class="input" name="name" maxlength="80" value="${t?.name || ''}" placeholder="Ex.: Semana com visitas"></label>
        ${!t ? html`<label class="field"><span>Copiar de</span><select class="input" name="copy_from"><option value="">Começar vazio</option>${cat.templates.map(x => html`<option value="${x.id}" ${x.id === cat.active_template ? raw('selected') : ''}>${x.name}</option>`)}</select></label>` : ''}
        <p class="err"></p></div>
        <div class="actions">${t && t.id !== cat.active_template ? html`<button class="btn ghost" data-rm style="color:var(--warn)">Remover</button>` : html`<button class="btn ghost" data-close>Cancelar</button>`}<button class="btn" data-ok>Salvar</button></div>`);
      s.el.querySelector('[data-rm]')?.addEventListener('click', async () => {
        if (!await EQ.confirm('Remover modelo?', `"${t.name}" e as peças dele serão apagados. Isso não pode ser desfeito.`, 'Remover', true)) return;
        try { await post('template_remove', { id: t.id }); s.close(); EQ.render(); } catch (e) { EQ.fail(e); }
      });
      s.el.querySelector('[data-ok]').onclick = async () => {
        try { await post('template_save', { id: t?.id, ...EQ.formData(s.el) }); s.close(); toast('Modelo salvo.'); EQ.render(); } catch (e) { s.el.querySelector('.err').textContent = e.message; }
      };
    }
  }, { manager: true });
})();
