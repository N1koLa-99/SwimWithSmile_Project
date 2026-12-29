/* ============================================================
   SwimWithSmile — Изглед с код (за родителя на дете или за самия възрастен плувец)
   Без здравни данни и без вътрешните бележки на треньорите.
   ============================================================ */
(() => {
  const S = window.__SWS;
  const { app, route, navigate, toast, err, esc, $, $$, fmtDate, fmtShort, fmtTime, fmtDay, ageFrom, emptyState, avatar, I, MOOD_EMOJI, logoMark } = S;

  const KEY_DATA = 'sws.parent', KEY_CREDS = 'sws.parentCreds';
  const store = {
    get(k, persistent) { try { return JSON.parse((persistent ? localStorage : sessionStorage).getItem(k)); } catch { return null; } },
    set(k, v, persistent) { try { (persistent ? localStorage : sessionStorage).setItem(k, JSON.stringify(v)); } catch {} },
    del(k) { try { sessionStorage.removeItem(k); localStorage.removeItem(k); } catch {} },
  };
  // Извиква се от формата за вход
  S.parentLogin = async (code, remember) => {
    const data = await API.parentDashboard(code);
    store.set(KEY_DATA, data);
    store.set(KEY_CREDS, { code }, false);
    if (remember) store.set(KEY_CREDS, { code }, true); else { try { localStorage.removeItem(KEY_CREDS); } catch {} }
    navigate('/parent/view');
  };
  S.parentRemembered = () => store.get(KEY_CREDS, true);

  route(/^\/parent\/view$/, async () => {
    document.body.classList.remove('has-topbar');
    let data = store.get(KEY_DATA);
    const creds = store.get(KEY_CREDS) || store.get(KEY_CREDS, true);
    if (!data && !creds) return navigate('/login?parent');
    if (data) paint(data);
    else app.innerHTML = `<div class="aqua-bg"></div><div class="wrap wrap-parent"><div class="skel" style="height:220px;margin-top:30px"></div></div>`;
    // винаги дърпаме свежи данни във фона
    if (creds) {
      try { data = await API.parentDashboard(creds.code); store.set(KEY_DATA, data); paint(data); }
      catch (e) {
        // Кодът е сменен или картонът е архивиран → изход. При липса на връзка пазим запомнения код.
        const gone = e.status === 404 || e.status === 400;
        if (gone) { store.del(KEY_DATA); store.del(KEY_CREDS); }
        if (gone || !data) { err(e); navigate('/login?parent'); }
      }
    }
  });

  function paint(d) {
    const c = d.child, st = d.stats || {}, lvl = st.level || {};
    const skills = d.skills || [];
    const doneSkills = skills.filter(s => s.done);
    const nextSkills = skills.filter(s => !s.done).slice(0, 3);
    const notes = (d.history || []).filter(h => h.parentNote).slice(0, 6);
    const pr = d.progress, prev = d.previousProgress;

    const stages = {};
    skills.forEach(s => (stages[s.stage] ||= { name: s.stageName, items: [] }).items.push(s));

    const bar = (l, v, pv) => v == null ? '' : `<div class="prog-row"><div class="prog-top"><span>${l}${pv != null && v > pv ? ` <span class="up-arrow">${I.up}</span>` : ''}</span><span class="val">${v}%</span></div><div class="prog-track"><div class="prog-fill" data-w="${v}"></div></div></div>`;
    const medal = (p) => p === 1 ? '🥇' : p === 2 ? '🥈' : p === 3 ? '🥉' : '🏁';

    // Тренировките: кога, кой ги води, дошъл ли е и какво е плувал
    const UP_N = 6, HIST_N = 10;
    const up = d.upcoming || [], hist = d.history || [];
    const marked = hist.filter(h => typeof h.attended === 'boolean' && h.status !== 'cancelled');
    const span = (x) => { const t = fmtTime(x.startTime); if (!t) return ''; const [hh, mm] = t.split(':').map(Number), e = hh * 60 + mm + (x.durationMin || 45);
      return `${t} – ${String(Math.floor(e / 60) % 24).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`; };
    const who = (x) => 'Води: ' + esc(x.coachName) + (x.groupName ? ' · ' + esc(x.groupName) : '');
    const more = (n, shown) => n > shown ? `<button type="button" class="btn btn-soft btn-sm p-more">Покажи всички (${n})</button>` : '';
    const trow = (h, hide) => {
      const st = h.status === 'cancelled' ? ['', 'отменена'] : h.attended === true ? ['y', 'беше там'] : h.attended === false ? ['n', 'отсъства'] : ['', 'не е отбелязано'];
      const swam = h.swam || [], sum = [h.meters ? `🏊 ${S.fmtM(h.meters)}` : '', h.kcal ? `🔥 ≈ ${h.kcal} kcal` : ''].filter(Boolean).join(' · ');
      return `<article class="p-tr"${hide ? ' hidden' : ''}>
        <div class="p-tr-h"><b>${esc(fmtDay(h.sessionDate))}</b><span class="p-tr-st ${st[0]}">${st[1]}</span></div>
        <small>${span(h)}${h.startTime ? ' · ' : ''}${who(h)}${h.location ? ' · ' + esc(h.location) : ''}${h.mood ? ' · ' + (MOOD_EMOJI[h.mood] || '') : ''}</small>
        ${swam.length ? `<ul class="p-swam">${swam.map(l => `<li><span>${esc(l.text)}</span>${l.m ? `<b>${S.fmtM(l.m)}</b>` : ''}</li>`).join('')}</ul>` : ''}
        ${h.swamNote ? `<p>${esc(h.swamNote)}</p>` : ''}
        ${sum ? `<div class="p-tr-sum">${sum}</div>` : ''}
        ${h.parentNote ? `<p class="p-tr-note">✉️ ${esc(h.parentNote)}</p>` : ''}
        ${h.attended === true && h.status !== 'cancelled' && !swam.length && !h.swamNote ? '<p class="subtle small">Треньорът не е записал какво е плувано.</p>' : ''}
      </article>`;
    };

    app.innerHTML = `
      <div class="aqua-bg"></div>
      <div class="parent-top">
        <div class="brand">${logoMark()}<div><div class="brand-name">Swim<span>With</span>Smile</div>${d.teamName ? `<div class="brand-team light">${esc(d.teamName)}</div>` : ''}</div></div>
        <button class="btn btn-glass btn-sm" id="pOut" style="margin-left:auto">${I.logout}<span>Изход</span></button>
      </div>
      <div class="wrap wrap-parent">
        <section class="p-hero rise">
          <div class="p-hero-lvl"><span class="p-lvl-ico">${lvl.icon || '💧'}</span></div>
          <div class="p-hero-main">
            <h1>${esc(c.firstName)} ${esc(c.lastName || '')}</h1>
            <p>${[c.ageYears != null ? c.ageYears + ' години' : '', c.groupName ? esc(c.groupName) : ''].filter(Boolean).join(' · ')}</p>
            <div class="p-lvl-name">Ниво ${lvl.no || 1}: <b>${esc(lvl.name || 'Капка')}</b></div>
            <div class="lvl-bar lvl-bar-lg light"><i style="width:${lvl.progress || 0}%"></i></div>
            <small>${st.points || 0} точки${lvl.next ? ` · още ${lvl.next.min - (st.points || 0)} до ${lvl.next.icon} ${esc(lvl.next.name)}` : ' · най-високото ниво! 🎉'}</small>
          </div>
        </section>

        <div class="p-stats rise">
          <div><b>${st.present || 0}</b><small>тренировки</small></div>
          <div><b>${st.pct30 != null ? st.pct30 + '%' : st.pct != null ? st.pct + '%' : '—'}</b><small>посещаемост</small></div>
          ${st.meters ? `<div><b>${S.fmtM(st.meters)}</b><small>изплувани</small></div>` : ''}
          ${st.kcal ? `<div><b>≈ ${st.kcal}</b><small>kcal</small></div>` : ''}
          <div><b>${st.streak || 0}🔥</b><small>поредни идвания</small></div>
          <div><b>${doneSkills.length}</b><small>умения</small></div>
        </div>

        <h2 class="p-h">Следващи тренировки${up.length ? ` <span class="badge">${up.length}</span>` : ''}</h2>
        <div class="card card-pad rise p-up">${up.length ? up.map((u, i) => `<div class="p-up-i"${i >= UP_N ? ' hidden' : ''}><b>${u.sessionDate === S.todayStr() ? 'Днес, ' : ''}${esc(fmtDay(u.sessionDate))}</b><span>${span(u)}</span><small>${who(u)}${u.location ? ' · ' + esc(u.location) : ''}</small></div>`).join('') + more(up.length, UP_N)
          : '<p class="subtle">Още няма записани. Попитай треньора за следващия час.</p>'}</div>

        <h2 class="p-h">Минали тренировки${hist.length ? ` <span class="badge">${hist.length}</span>` : ''}</h2>
        <div class="card card-pad rise">
          ${hist.length ? `${marked.length ? `<div class="att-strip" aria-hidden="true">${marked.slice(0, 30).reverse().map(h => `<i class="${h.attended ? 'y' : 'n'}" title="${fmtShort(h.sessionDate)}"></i>`).join('')}</div>` : ''}
            <div class="p-hist">${hist.map((h, i) => trow(h, i >= HIST_N)).join('')}${more(hist.length, HIST_N)}</div>`
          : `<p class="subtle">Още няма тренировки.</p>`}
        </div>

        ${notes.length ? `<h2 class="p-h">От треньора</h2>
          <div class="p-notes rise">${notes.map(n => `<div class="p-note"><small>${esc(fmtShort(n.sessionDate))} · ${esc(String(n.coachName).split(' ')[0])}${n.mood ? ' · ' + (MOOD_EMOJI[n.mood] || '') : ''}</small><p>${esc(n.parentNote)}</p></div>`).join('')}</div>` : ''}

        <h2 class="p-h">Умения <span class="badge">${doneSkills.length}/${skills.length}</span></h2>
        <div class="card card-pad rise">
          ${nextSkills.length ? `<p class="subtle" style="margin-bottom:14px">Следва: ${nextSkills.map(s => `<b>${s.icon} ${esc(s.name)}</b>`).join(', ')}</p>` : ''}
          ${Object.keys(stages).sort().map(k => `<div class="sk-stage"><div class="sk-stage-h"><span class="sk-no">${k}</span><b>${esc(stages[k].name)}</b><small>${stages[k].items.filter(s => s.done).length}/${stages[k].items.length}</small></div>
            <div class="sk-grid">${stages[k].items.map(s => `<div class="sk ${s.done ? 'done' : 'locked'}"><span class="sk-ico">${s.icon}</span><span class="sk-n">${esc(s.name)}</span>${s.done ? `<span class="sk-sub">${I.check} ${fmtShort(s.achievedDate)}</span>` : ''}</div>`).join('')}</div></div>`).join('') || '<p class="subtle">Скоро.</p>'}
        </div>

        <h2 class="p-h">Награди 🏆</h2>
        ${(d.achievements || []).length ? `<div class="stagger" style="display:grid;gap:12px">${d.achievements.map(a => `
          <div class="ach"><div class="ach-ico">${a.icon || '🏅'}</div>
            <div class="ach-main"><div class="n">${esc(a.name)}</div>${a.reward ? `<div class="r">🎁 ${esc(a.reward)}</div>` : ''}${a.note ? `<div class="subtle small">„${esc(a.note)}"</div>` : ''}</div>
            <div class="ach-date">${fmtDate(a.awardedDate)}</div></div>`).join('')}</div>`
          : emptyState(I.trophy, 'Още няма награди', 'Скоро ще дойдат! 💪')}

        ${(d.competitions || []).length ? `<h2 class="p-h">Състезания</h2><div class="stagger" style="display:grid;gap:12px">${d.competitions.map(k => `
          <div class="comp"><div class="comp-medal">${k.place && k.place > 3 ? `<span>${k.place}</span>` : medal(k.place)}</div>
            <div class="comp-main"><b>${esc(k.eventName)}</b><small>${fmtDate(k.eventDate)}${k.location ? ' · ' + esc(k.location) : ''}</small>
              ${k.discipline ? `<div class="comp-res">${esc(k.discipline)}${k.timeText ? ` · <b>${esc(k.timeText)}</b>` : ''}${k.place ? ` · ${k.place} място` : ''}${k.isPB ? ' <span class="tag tag-pb">Личен рекорд</span>' : ''}</div>` : ''}
              ${k.results ? `<div class="subtle small">${esc(k.results)}</div>` : ''}</div></div>`).join('')}</div>` : ''}

        ${pr ? `<h2 class="p-h">Напредък</h2><div class="card card-pad rise">
          <div class="pc-head"><strong>${esc(pr.periodLabel || 'Оценка')}</strong><span class="subtle">${fmtDate(pr.assessmentDate)}</span></div>
          ${bar('Сила', pr.physStrength, prev?.physStrength)}${bar('Гъвкавост', pr.physFlexibility, prev?.physFlexibility)}${bar('Издръжливост', pr.physEndurance, prev?.physEndurance)}${bar('Координация', pr.physCoordination, prev?.physCoordination)}
          ${pr.nextGoals ? `<hr class="divider"><div class="info-item"><div class="k">Следваща цел</div><div class="v">${esc(pr.nextGoals)}</div></div>` : ''}
        </div>` : ''}

        ${c.goals ? `<div class="card card-pad rise" style="margin-top:20px"><div class="info-item"><div class="k">Цели</div><div class="v">${esc(c.goals)}</div></div></div>` : ''}

        <p class="subtle small" style="text-align:center;margin-top:26px">Здравните данни и вътрешните бележки на треньорите не се показват тук.</p>
      </div>`;
    $$('.p-more').forEach(b => b.onclick = () => { $$('[hidden]', b.parentElement).forEach(x => { x.hidden = false; }); b.remove(); });
    $('#pOut').onclick = () => { store.del(KEY_DATA); store.del(KEY_CREDS); navigate('/login?parent'); };
    requestAnimationFrame(() => setTimeout(() => $$('.prog-fill').forEach(f => f.style.width = f.dataset.w + '%'), 60));
  }
})();
