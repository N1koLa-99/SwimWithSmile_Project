/* ============================================================
   SwimWithSmile — Изглед с код (за родителя на дете или за самия възрастен плувец)
   Без здравни данни и без вътрешните бележки на треньорите.
   ============================================================ */
(() => {
  const S = window.__SWS;
  const { app, route, navigate, toast, err, esc, $, $$, fmtDate, fmtShort, fmtTime, fmtDay, I, MOOD_EMOJI, logoMark, ico, emblem, prizePic } = S;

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
    else app.innerHTML = `<div class="pv"><div class="pv-hero" style="min-height:250px"></div><div class="pv-in pv-lift"><div class="skel" style="height:84px"></div><div class="skel" style="height:220px;margin-top:24px"></div></div></div>`;
    // винаги дърпаме свежи данни във фона
    if (creds) {
      try {
        const fresh = await API.parentDashboard(creds.code);
        // същите данни → не прерисуваме, за да не се затвори отворена тренировка
        const same = data && JSON.stringify(data) === JSON.stringify(fresh);
        data = fresh; store.set(KEY_DATA, data);
        if (!same) paint(data);
      }
      catch (e) {
        // Кодът е сменен или картонът е архивиран → изход. При липса на връзка пазим запомнения код.
        const gone = e.status === 404 || e.status === 400;
        if (gone) { store.del(KEY_DATA); store.del(KEY_CREDS); }
        if (gone || !data) { err(e); navigate('/login?parent'); }
      }
    }
  });

  const HIST_STEP = 5;
  const MON = ['яну', 'фев', 'мар', 'апр', 'май', 'юни', 'юли', 'авг', 'сеп', 'окт', 'ное', 'дек'];
  const nice = (x) => { x = String(x || ''); return x.charAt(0).toUpperCase() + x.slice(1); };
  const dayName = (d) => nice(fmtDay(d).split(',')[0]);
  const span = (x) => {
    const t = fmtTime(x.startTime); if (!t) return '';
    const [h, m] = t.split(':').map(Number), e = h * 60 + m + (x.durationMin || 45), p = (n) => String(n).padStart(2, '0');
    return `${t} – ${p(Math.floor(e / 60) % 24)}:${p(e % 60)}`;
  };
  const inDays = (d) => { const n = Math.round((S.parseD(d) - S.parseD(S.todayStr())) / 86400000); return n <= 0 ? 'Днес' : n === 1 ? 'Утре' : `След ${n} дни`; };
  const tile = (d, cls = '') => { const [, m, day] = String(d).split('-').map(Number); return `<span class="pv-date ${cls}" aria-hidden="true"><b>${day}</b><small>${MON[m - 1]}</small></span>`; };
  const fact = (k, v) => v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '';
  // Ред, който се отваря с натискане
  const fold = (cls, head, body) => `<div class="pv-fold ${cls}"><button type="button" class="pv-row" aria-expanded="false">${head}<span class="pv-chev">${I.chevD}</span></button><div class="pv-body" hidden>${body}</div></div>`;

  // „150 м крака кроул" → 150 м | крака кроул; „2 x 100 гръб" → 200 м | 2 x 100 гръб
  const swimRow = (l) => {
    const txt = l.m ? String(l.text).replace(new RegExp('^' + l.m + '\\s*(?:метра|метри|м\\.?|m)?\\s+', 'i'), '') : l.text;
    return `<li><b>${l.m ? S.fmtM(l.m) : ''}</b><span>${esc(nice(txt))}</span></li>`;
  };
  const STATUS = (h) => h.status === 'cancelled' ? ['off', 'Отменена', I.ban] : h.attended === true ? ['y', 'Беше на тренировка', I.check] : h.attended === false ? ['n', 'Отсъства', I.x] : ['', 'Не е отбелязано', ''];
  function training(h) {
    const [cls, label, ico] = STATUS(h), swam = h.swam || [], was = cls === 'y';
    const head = `${tile(h.sessionDate, cls)}
      <span class="pv-main"><b>${dayName(h.sessionDate)}</b><small>${[fmtTime(h.startTime), esc(String(h.coachName).split(' ')[0])].filter(Boolean).join(' · ')}</small></span>
      <span class="pv-end">${was && h.meters ? `<b>${S.fmtM(h.meters)}</b>` : was ? '' : `<span class="pv-tag ${cls}">${label}</span>`}${was ? `<span class="pv-ok" role="img" aria-label="${label}">${ico}</span>` : ''}</span>`;
    const body = `
      ${swam.length ? `<ol class="pv-swim">${swam.map(swimRow).join('')}</ol>` : ''}
      ${was && !swam.length && !h.swamNote ? '<p class="pv-text pv-dim">Упражненията не са записани.</p>' : ''}
      ${h.meters ? `<p class="pv-sum"><span>Общо</span><b>${S.fmtM(h.meters)}</b>${h.kcal ? `<small>≈ ${h.kcal} kcal</small>` : ''}</p>` : ''}
      ${h.swamNote ? `<p class="pv-text">${esc(nice(h.swamNote))}</p>` : ''}
      ${h.parentNote ? `<blockquote class="pv-quote"><p>${esc(h.parentNote)}</p><cite>${esc(h.coachName)}</cite></blockquote>` : ''}
      <dl class="pv-facts">${fact('Час', span(h))}${fact('Треньор', esc(h.coachName))}${fact('Група', esc(h.groupName || ''))}${fact('Място', esc(h.location || ''))}${fact('Настроение', h.mood ? `${MOOD_EMOJI[h.mood] || ''} ${esc(h.mood)}` : '')}</dl>`;
    return fold('pv-tr', head, body);
  }

  function paint(d) {
    const c = d.child, st = d.stats || {}, lvl = st.level || {};
    const skills = d.skills || [], up = d.upcoming || [], hist = d.history || [];
    const notes = hist.filter(h => h.parentNote).slice(0, 2);
    const pr = d.progress, prev = d.previousProgress;
    const pct = st.pct30 != null ? st.pct30 : st.pct;
    const next = up[0], later = up.slice(1);

    const stages = {};
    skills.forEach(s => (stages[s.stage] ||= { name: s.stageName, items: [] }).items.push(s));
    const doneN = skills.filter(s => s.done).length;

    const bar = (l, v, pv) => v == null ? '' : `<div class="prog-row"><div class="prog-top"><span>${l}${pv != null && v > pv ? ` <span class="up-arrow">${I.up}</span>` : ''}</span><span class="val">${v}%</span></div><div class="prog-track"><div class="prog-fill" data-w="${v}"></div></div></div>`;
    const medal = (p) => p >= 1 && p <= 3 ? `<span class="mdl mdl-${p}" role="img" aria-label="${p} място">${ico('podium')}</span>` : ico('finish');
    const sec = (title, side, body) => `<section class="pv-sec"><header><h2>${title}</h2>${side ? `<span>${side}</span>` : ''}</header>${body}</section>`;
    // Награди: най-отпред е следващата, после спечелените, накрая по-далечните
    const pts = st.points || 0, prizes = d.prizes || [], levels = d.levels || [];
    const won = prizes.filter(z => z.given || z.reached), ahead = prizes.filter(z => !z.given && !z.reached), goal = ahead[0];
    const needTxt = (z) => { const l = z.levelNo && levels[z.levelNo - 1]; return l ? `ниво ${esc(l.name)}` : `${z.need} точки`; };
    const prizeSec = !prizes.length ? '' : sec('Награди', won.length ? `${won.length} от ${prizes.length}` : '', `<div class="pv-card">
      ${goal ? `<div class="pv-goal">${prizePic(goal, 'big')}<div class="pv-main"><em>Следваща награда</em><b>${esc(goal.name)}</b>
        <span class="lvl-bar lvl-bar-lg" role="img" aria-label="${pts} от ${goal.need} точки"><i style="width:${Math.min(100, Math.round(pts / goal.need * 100))}%"></i></span>
        <small>Още ${goal.need - pts} ${goal.need - pts === 1 ? 'точка' : 'точки'}${goal.levelNo ? ` до ${needTxt(goal)}` : ''}</small></div></div>` : ''}
      ${won.length || ahead.length > 1 ? `<ul class="pv-prizes">${[...won, ...ahead.slice(1)].map(z => `<li class="${z.given || z.reached ? 'won' : ''}">${prizePic(z)}<span class="pv-main"><b>${esc(z.name)}</b><small>${z.given ? `Получена на ${fmtDate(z.givenDate)}` : z.reached ? 'Спечелена! Треньорът ще я връчи.' : `При ${needTxt(z)}`}</small></span>${z.given ? `<span class="pv-ok" role="img" aria-label="Получена">${I.check}</span>` : ''}</li>`).join('')}</ul>` : ''}
    </div>`);
    // нивото като въже на коридор — 16 шамандури
    const rope = Array.from({ length: 16 }, (_, i) => `<i class="${i < Math.ceil((lvl.progress || 0) / 100 * 16) ? 'on' : ''}"></i>`).join('');

    app.innerHTML = `
      <div class="pv">
        <div class="pv-hero">
          <div class="pv-in">
            <div class="pv-top">
              <div class="brand">${logoMark()}<div><div class="brand-name">Swim<span>With</span>Smile</div>${d.teamName && d.teamName !== 'SwimWithSmile' ? `<div class="brand-team light">${esc(d.teamName)}</div>` : ''}</div></div>
              <button class="btn btn-glass btn-sm" id="pOut" aria-label="Изход">${I.logout}<span>Изход</span></button>
            </div>
            <div class="pv-who">
              ${emblem(lvl.icon, 'lvm-xl')}
              <div>
                <h1>${esc(c.firstName)} ${esc(c.lastName || '')}</h1>
                <p>${[c.ageYears != null ? c.ageYears + ' години' : '', c.groupName ? esc(c.groupName) : ''].filter(Boolean).join(' · ')}</p>
              </div>
            </div>
            <div class="pv-rope" role="img" aria-label="Ниво ${lvl.no || 1}, ${esc(lvl.name || 'Капка')}, ${lvl.progress || 0}% до следващото">${rope}</div>
            <div class="pv-ropet"><b>Ниво ${lvl.no || 1} · ${esc(lvl.name || 'Капка')}</b><span>${lvl.next ? `още ${lvl.next.min - (st.points || 0)} точки до ${esc(lvl.next.name)}` : 'най-високото ниво'}</span></div>
          </div>
        </div>

        <div class="pv-in pv-lift">
          <dl class="pv-stats">
            <div><dd>${st.present || 0}</dd><dt>тренировки</dt></div>
            <div><dd>${pct != null ? pct + '%' : '–'}</dd><dt>посещаемост</dt></div>
            <div><dd>${st.meters ? S.fmtM(st.meters) : '–'}</dd><dt>изплувани</dt></div>
            <div><dd>${st.streak || 0}</dd><dt>поредни</dt></div>
          </dl>

          <div class="pv-cols">
            <div class="pv-col">
              ${sec('Следваща тренировка', '', next ? `<div class="pv-card pv-next">
                  <div class="pv-nx">${tile(next.sessionDate, 'big')}
                    <div class="pv-main"><em>${inDays(next.sessionDate)}</em><b>${dayName(next.sessionDate)}, ${span(next)}</b><small>${[esc(next.coachName), esc(next.location || '')].filter(Boolean).join(' · ')}</small></div></div>
                  ${later.length ? fold('pv-later', `<span class="pv-main"><b>Още ${later.length === 1 ? 'една записана' : later.length + ' записани'}</b></span>`,
                    `<ul class="pv-uplist">${later.map(u => `<li>${tile(u.sessionDate)}<span class="pv-main"><b>${dayName(u.sessionDate)}, ${span(u)}</b><small>${[esc(u.coachName), esc(u.location || '')].filter(Boolean).join(' · ')}</small></span></li>`).join('')}</ul>`) : ''}
                </div>` : '<div class="pv-card pv-empty">Няма записана следваща тренировка.</div>')}

              ${sec('Тренировки', hist.length ? `${hist.length} общо` : '', hist.length ? `<div class="pv-card pv-list"><div id="pvHist"></div><button type="button" class="pv-more" id="pvMore"></button></div>` : '<div class="pv-card pv-empty">Още няма минали тренировки.</div>')}
            </div>

            <div class="pv-col">
              ${notes.length ? sec('От треньора', '', notes.map(n => `<blockquote class="pv-card pv-quote"><p>${esc(n.parentNote)}</p><cite>${esc(n.coachName)}, ${esc(fmtShort(n.sessionDate))}</cite></blockquote>`).join('')) : ''}

              ${prizeSec}

              ${skills.length ? sec('Умения', `${doneN} от ${skills.length}`, `<div class="pv-card pv-list">${Object.keys(stages).sort().map(k => { const g = stages[k], n = g.items.filter(s => s.done).length;
                return fold('pv-stage', `<span class="pv-main"><b>${esc(g.name)}</b><span class="pv-seg" aria-hidden="true">${g.items.map(s => `<i class="${s.done ? 'on' : ''}"></i>`).join('')}</span></span><span class="pv-end"><small>${n} от ${g.items.length}</small></span>`,
                  `<ul class="pv-skills">${g.items.map(s => `<li class="${s.done ? 'on' : ''}"><span class="pv-ski">${ico(s.icon, s.name)}</span><span>${esc(s.name)}</span>${s.done ? `<small class="pv-got">${s.achievedDate ? fmtShort(s.achievedDate).split(' ')[1] : ''}${I.check}</small>` : `<small>+${s.points} т.</small>`}</li>`).join('')}</ul>`); }).join('')}</div>`) : ''}

              ${(d.achievements || []).length ? sec('Отличия', `${d.achievements.length}`, `<div class="pv-stack">${d.achievements.map(a => `
                <div class="ach"><div class="ach-ico">${ico(a.icon, a.name, 'medal')}</div>
                  <div class="ach-main"><div class="n">${esc(a.name)}</div>${a.reward ? `<div class="r">${esc(a.reward)}</div>` : ''}${a.note ? `<div class="subtle small">${esc(a.note)}</div>` : ''}</div>
                  <div class="ach-date">${fmtDate(a.awardedDate)}</div></div>`).join('')}</div>`) : ''}

              ${(d.competitions || []).length ? sec('Състезания', `${d.competitions.length}`, `<div class="pv-stack">${d.competitions.map(k => `
                <div class="comp"><div class="comp-medal">${k.place && k.place > 3 ? `<span>${k.place}</span>` : medal(k.place)}</div>
                  <div class="comp-main"><b>${esc(k.eventName)}</b><small>${fmtDate(k.eventDate)}${k.location ? ' · ' + esc(k.location) : ''}</small>
                    ${k.discipline ? `<div class="comp-res">${esc(k.discipline)}${k.timeText ? ` · <b>${esc(k.timeText)}</b>` : ''}${k.place ? ` · ${k.place} място` : ''}${k.isPB ? ' <span class="tag tag-pb">Личен рекорд</span>' : ''}</div>` : ''}
                    ${k.results ? `<div class="subtle small">${esc(k.results)}</div>` : ''}</div></div>`).join('')}</div>`) : ''}

              ${pr ? sec('Напредък', fmtDate(pr.assessmentDate), `<div class="pv-card pv-pad">
                ${bar('Сила', pr.physStrength, prev?.physStrength)}${bar('Гъвкавост', pr.physFlexibility, prev?.physFlexibility)}${bar('Издръжливост', pr.physEndurance, prev?.physEndurance)}${bar('Координация', pr.physCoordination, prev?.physCoordination)}
                ${pr.nextGoals ? `<dl class="pv-facts">${fact('Следваща цел', esc(pr.nextGoals))}</dl>` : ''}</div>`) : ''}

              ${c.goals ? sec('Цели', '', `<div class="pv-card pv-pad"><p class="pv-text">${esc(c.goals)}</p></div>`) : ''}
            </div>
          </div>
          <p class="pv-foot">Здравните данни и вътрешните бележки на треньорите не се показват тук.</p>
        </div>
      </div>`;

    // Минали тренировки: по няколко наведнъж, всяка се отваря с натискане
    const box = $('#pvHist'), moreB = $('#pvMore');
    let shown = 0;
    const addMore = () => {
      const from = shown; shown = Math.min(hist.length, shown ? shown + HIST_STEP * 2 : HIST_STEP);
      box.insertAdjacentHTML('beforeend', hist.slice(from, shown).map(training).join(''));
      const left = hist.length - shown;
      moreB.hidden = !left; moreB.textContent = 'Покажи още';
      if (from) $$('.pv-row', box)[from]?.focus({ preventScroll: true });
    };
    if (box) { addMore(); moreB.onclick = addMore; }

    $('.pv').addEventListener('click', (e) => {
      const b = e.target.closest('.pv-row'); if (!b) return;
      const open = b.getAttribute('aria-expanded') !== 'true';
      b.setAttribute('aria-expanded', open);
      b.nextElementSibling.hidden = !open;
    });
    $('#pOut').onclick = () => { store.del(KEY_DATA); store.del(KEY_CREDS); navigate('/login?parent'); };
    requestAnimationFrame(() => setTimeout(() => $$('.prog-fill').forEach(f => f.style.width = f.dataset.w + '%'), 60));
  }
})();
