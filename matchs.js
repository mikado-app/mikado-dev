async function fetchPlayerData(player, oppAbbrev, season) {
  const pid = player.id;
  const pos = player.positionCode || '?';

  let log = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const data = await fetchJSON(`${NHL_API}/player/${pid}/game-log/20262027/2`);
      log = data.gameLog || [];
      break;
    } catch { await new Promise(r => setTimeout(r, 800)); }
  }

  const s10 = sumStats(log, 10);
  const s5  = sumStats(log, 5);
  const s2  = sumStats(log, 2);
  const s1  = sumStats(log, 1);
  const b2b = b2bPoints(log);
  const onB2B = isB2B(log);
  const h2hSzn = h2hStats(log, oppAbbrev);

  let h2h5 = { pts: 0, gp: 0 };
  if (pos !== 'G') {
    try { h2h5 = await h2hMultiSeason(pid, oppAbbrev); } catch {}
  }

  return {
    name: `${player.firstName?.default || ''} ${player.lastName?.default || ''}`.trim(),
    pos,
    pts10: s10.pts, g10: s10.g, a10: s10.a,
    pts5: s5.pts, pts2: s2.pts, pts1: s1.pts,
    b2b, onB2B,
    h2hSznPts: h2hSzn.pts, h2hSznGP: h2hSzn.gp,
    h2h5Pts: h2h5.pts, h2h5GP: h2h5.gp,
    pid
  };
}

async function buildTeamTable(roster, teamAbbrev, oppAbbrev, season, gameId) {
  const rows = [];
  for (const player of roster) {
    const row = await fetchPlayerData(player, oppAbbrev, season);
    rows.push(row);
  }
  rows.sort((a,b) => b.pts10 - a.pts10 || b.pts5 - a.pts5);
  return rows;
}

function teamLogoHTML(abbrev, darkLogo) {
  const logo = darkLogo || `https://assets.nhle.com/logos/nhl/svg/${abbrev}_dark.svg`;
  return `<img src="${logo}" alt="${abbrev}" style="width:36px;height:36px;object-fit:contain;filter:drop-shadow(0 0 4px rgba(0,0,0,0.5))">`;
}

function renderTable(rows, tableId) {
  return `
  <div class="table-wrap">
  <table id="${tableId}">
    <thead>
      <tr>
        <th>#</th>
        <th onclick="sortTable('${tableId}',1)" title="Nom">Joueur</th>
        <th onclick="sortTable('${tableId}',2)" title="Position">Pos</th>
        <th onclick="sortTable('${tableId}',3)" class="sorted" title="Points 10 derniers matchs">Pts<br>10M</th>
        <th onclick="sortTable('${tableId}',4)" title="Points 5 derniers matchs">Pts<br>5M</th>
        <th onclick="sortTable('${tableId}',5)" title="Points 2 derniers matchs">Pts<br>2M</th>
        <th onclick="sortTable('${tableId}',6)" title="Points au dernier match">Pts<br>Der.</th>
        <th onclick="sortTable('${tableId}',7)" title="Passes 10 derniers matchs">Passe<br>10M</th>
        <th onclick="sortTable('${tableId}',8)" title="Buts 10 derniers matchs">But<br>10M</th>
        <th onclick="sortTable('${tableId}',9)" title="Points en back-to-back">Pts<br>B2B</th>
        <th onclick="sortTable('${tableId}',10)" title="Points face à l'adversaire cette saison">H2H<br>Saison</th>
        <th onclick="sortTable('${tableId}',11)" title="Points face à l'adversaire 5 dernières saisons">H2H<br>5 Saisons</th>
      </tr>
    </thead>
    <tbody>
    ${rows.map((r,i) => `
      <tr>
        <td class="rank">${i+1}</td>
        <td>${r.name}${r.onB2B ? ' <span style="color:var(--accent);font-size:10px" title="Match hier aussi">B2B</span>' : ''}</td>
        <td><span class="pos-badge pos-${r.pos}">${r.pos}</span></td>
        <td class="${valClass(r.pts10)}">${r.pts10}</td>
        <td class="${valClass(r.pts5)}">${r.pts5}</td>
        <td class="${valClass(r.pts2)}">${r.pts2}</td>
        <td class="${valClass(r.pts1)}">${r.pts1}</td>
        <td class="${valClass(r.a10)}">${r.a10}</td>
        <td class="${valClass(r.g10)}">${r.g10}</td>
        <td class="${r.b2b > 0 ? 'b2b-yes' : 'val-zero'}">${r.b2b || '—'}</td>
        <td>${h2hText(r.h2hSznPts, r.h2hSznGP)}</td>
        <td>${h2hText(r.h2h5Pts, r.h2h5GP)}</td>
      </tr>`).join('')}
    </tbody>
  </table>
  </div>`;
}

function sortTable(tableId, colIdx) {
  const table = document.getElementById(tableId);
  if (!table) return;
  const tbody = table.querySelector('tbody');
  const rows = Array.from(tbody.querySelectorAll('tr'));
  const ths = table.querySelectorAll('th');
  ths.forEach(t => t.classList.remove('sorted'));
  ths[colIdx].classList.add('sorted');
  rows.sort((a,b) => {
    const av = parseFloat(a.cells[colIdx]?.textContent) || 0;
    const bv = parseFloat(b.cells[colIdx]?.textContent) || 0;
    return bv - av;
  });
  rows.forEach((r,i) => { r.cells[0].textContent = i+1; tbody.appendChild(r); });
}

function exportCSV(rows, filename) {
  const headers = ['Rang','Joueur','Position','Pts 10M','Pts 5M','Pts 2M','Pts Der.','Passes 10M','Buts 10M','Pts B2B','H2H Saison','H2H 5 Saisons'];
  const csvRows = [headers.join(',')];
  rows.forEach((r,i) => {
    csvRows.push([
      i+1,
      `"${r.name}"`, r.pos, r.pts10, r.pts5, r.pts2, r.pts1,
      r.a10, r.g10, r.b2b,
      `"${r.h2hSznPts}pt/${r.h2hSznGP}M"`,
      `"${r.h2h5Pts}pt/${r.h2h5GP}M"`
    ].join(','));
  });
  const blob = new Blob([csvRows.join('\n')], {type:'text/csv;charset=utf-8;'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}


const tableData = {};
const matchInfo = {};

function cacheKey() { return `mikado_nhl_v2_${today()}`; }

function readCache() {
  try { return JSON.parse(localStorage.getItem(cacheKey())) || {}; } catch(e) { return {}; }
}

function saveMatchCache(matchId, teamsData) {
  try {
    const c = readCache();
    c[matchId] = teamsData;
    localStorage.setItem(cacheKey(), JSON.stringify(c));
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith('mikado_nhl_cache_') || (k.startsWith('mikado_nhl_v2_') && k !== cacheKey())) {
        localStorage.removeItem(k);
      }
    }
  } catch(e) {}
}

function buildMatchHeader(away, home, gameTime) {
  const awayLogo = away.darkLogo || `https://assets.nhle.com/logos/nhl/svg/${away.abbrev}_dark.svg`;
  const homeLogo = home.darkLogo || `https://assets.nhle.com/logos/nhl/svg/${home.abbrev}_dark.svg`;
  return `
      <div class="match-vs">
        <div class="match-team-block">
          <img src="${awayLogo}" class="team-logo" alt="${away.abbrev}">
          <span class="match-team-abbrev">${away.abbrev}</span>
        </div>
        <div class="match-team-block">
          <img src="${homeLogo}" class="team-logo" alt="${home.abbrev}">
          <span class="match-team-abbrev">${home.abbrev}</span>
        </div>
      </div>`;
}

function buildTabHTML(abbrev, logo, isAway) {
  return `${isAway ? '✈' : '🏠'} <img src="${logo}" style="width:20px;height:20px;object-fit:contain;vertical-align:middle;margin:0 4px"> ${abbrev}`;
}

function setMatchBtn(matchId, text, disabled) {
  const b = document.getElementById(`btn_${matchId}`);
  if (!b) return;
  b.textContent = text;
  b.disabled = !!disabled;
}

function showMatchTeam(matchId, abbrev) {
  const info = matchInfo[matchId];
  const tabsEl = document.getElementById(`tabs_${matchId}`);
  const contentEl = document.getElementById(`content_${matchId}`);
  tabsEl.querySelectorAll('.team-tab').forEach(t => t.classList.toggle('active', t.dataset.abbrev === abbrev));
  const rows = info.teamsData[abbrev] || [];
  const oppAbbrev = abbrev === info.away.abbrev ? info.home.abbrev : info.away.abbrev;
  tableData[`${matchId}_${abbrev}`] = rows;
  contentEl.innerHTML = `
    <div class="export-row">
      <button class="btn-sm" onclick="exportCSV(tableData['${matchId}_${abbrev}'],'${abbrev}_vs_${oppAbbrev}_${info.dateStr}.csv')">Exporter CSV</button>
    </div>
    ${renderTable(rows, `tbl_${matchId}_${abbrev}`)}
    <p class="note">Trié par Pts 10M · Clique sur un en-tête de colonne pour retrier · H2H = face-à-face · B2B = back-to-back</p>`;
}

function renderMatchBody(matchId) {
  const info = matchInfo[matchId];
  const tabsEl = document.getElementById(`tabs_${matchId}`);
  tabsEl.innerHTML = '';
  for (const teamObj of [info.away, info.home]) {
    const abbrev = teamObj.abbrev;
    const isAway = abbrev === info.away.abbrev;
    const logo = teamObj.darkLogo || `https://assets.nhle.com/logos/nhl/svg/${abbrev}_dark.svg`;
    const tab = document.createElement('button');
    tab.className = 'team-tab';
    tab.dataset.abbrev = abbrev;
    tab.innerHTML = buildTabHTML(abbrev, logo, isAway);
    tab.onclick = () => showMatchTeam(matchId, abbrev);
    tabsEl.appendChild(tab);
  }
  document.getElementById(`body_${matchId}`).style.display = 'block';
  document.getElementById('legend').style.display = 'block';
  showMatchTeam(matchId, info.away.abbrev);
  setMatchBtn(matchId, '▲ Masquer', false);
}

async function toggleMatch(matchId, force = false) {
  const info = matchInfo[matchId];
  if (!info || info.loading) return;
  const body = document.getElementById(`body_${matchId}`);

  // Déjà chargé : on affiche / masque
  if (info.teamsData && !force) {
    const hidden = body.style.display === 'none';
    body.style.display = hidden ? 'block' : 'none';
    setMatchBtn(matchId, hidden ? '▲ Masquer' : '▼ Voir les stats', false);
    return;
  }

  // En cache : affichage immédiat
  if (!force) {
    const cached = readCache()[matchId];
    if (cached) {
      info.teamsData = cached;
      renderMatchBody(matchId);
      document.getElementById(`mstatus_${matchId}`).innerHTML = `<a href="#" style="color:#fff;text-decoration:none" onclick="toggleMatch('${matchId}', true);return false;">↻ Recharger ce match</a>`;
      return;
    }
  }

  info.loading = true;
  info.teamsData = null;
  const statusEl = document.getElementById(`mstatus_${matchId}`);
  setMatchBtn(matchId, '⏳ Chargement...', true);
  const season = '20262027';
  const { away, home } = info;

  try {
    let awayRoster = [], homeRoster = [];
    statusEl.textContent = 'Récupération des effectifs...';
    try {
      const ar = await fetchJSON(`${NHL_API}/roster/${away.abbrev}/${season}`);
      awayRoster = [...(ar.forwards||[]), ...(ar.defensemen||[]), ...(ar.goalies||[])];
    } catch {}
    try {
      const hr = await fetchJSON(`${NHL_API}/roster/${home.abbrev}/${season}`);
      homeRoster = [...(hr.forwards||[]), ...(hr.defensemen||[]), ...(hr.goalies||[])];
    } catch {}

    const teamsData = {};
    for (const [abbrev, roster, opp] of [[away.abbrev, awayRoster, home.abbrev], [home.abbrev, homeRoster, away.abbrev]]) {
      statusEl.textContent = `Analyse ${abbrev} vs ${opp} — ${roster.length} joueurs...`;
      teamsData[abbrev] = await buildTeamTable(roster, abbrev, opp, season, info.game.id);
    }

    info.teamsData = teamsData;
    saveMatchCache(matchId, teamsData);
    renderMatchBody(matchId);
    statusEl.innerHTML = `<a href="#" style="color:#fff;text-decoration:none" onclick="toggleMatch('${matchId}', true);return false;">↻ Recharger ce match</a>`;
  } catch(e) {
    statusEl.innerHTML = `<span style="color:var(--red)">Erreur de chargement.</span> <button class="btn-sm" onclick="toggleMatch('${matchId}', true)">↻ Réessayer</button>`;
    setMatchBtn(matchId, '▼ Voir les stats', false);
  }
  info.loading = false;
}

async function loadAll() {
  const btn = document.getElementById('load-btn');
  btn.disabled = true;
  document.getElementById('legend').style.display = 'none';

  const dateStr = today();
  document.getElementById('header-date').textContent = fmt(dateStr);
  setStatus('Récupération des matchs du jour...', true);

  let schedule;
  try {
    schedule = await fetchJSON(`${NHL_API}/schedule/${dateStr}`);
  } catch(e) {
    setStatus('Connexion échouée — réessaie dans quelques secondes.');
    document.getElementById('matches-container').innerHTML = `
      <div class="empty">
        <span class="big" style="font-size:28px;color:var(--red)">Connexion échouée</span>
        <p style="margin-top:1rem;font-size:13px;color:var(--muted);line-height:2;text-align:left;max-width:480px;margin-left:auto;margin-right:auto">
          <strong style="color:var(--text)">Solutions :</strong><br>
          1. Désactive ton bloqueur de pub<br>
          2. Réessaie dans quelques secondes<br>
          3. Utilise Chrome ou Edge
        </p>
        <button onclick="loadAll()" style="margin-top:1.5rem;background:var(--accent);color:#0a0c10;border:none;padding:10px 24px;font-family:'Barlow Condensed',sans-serif;font-weight:700;font-size:14px;cursor:pointer;border-radius:4px;text-transform:uppercase">↻ Réessayer</button>
      </div>`;
    btn.disabled = false;
    return;
  }

  const games = schedule?.gameWeek?.[0]?.games || [];
  if (!games.length) {
    document.getElementById('matches-container').innerHTML = `<div class="empty"><span class="big">0</span>Aucun match prévu aujourd'hui</div>`;
    setStatus('Aucun match trouvé.');
    btn.disabled = false;
    return;
  }

  const container = document.getElementById('matches-container');
  container.innerHTML = '';
  const cache = readCache();

  for (const game of games) {
    const home = game.homeTeam;
    const away = game.awayTeam;
    const gameTime = game.startTimeUTC ? new Date(game.startTimeUTC).toLocaleTimeString('fr-CA', {hour:'2-digit', minute:'2-digit', timeZone:'America/Toronto'}) : '';
    const matchId = `match_${game.id}`;
    matchInfo[matchId] = { game, away, home, dateStr, teamsData: null, loading: false };

    const section = document.createElement('div');
    section.className = 'match-section';
    section.innerHTML = `
      <div class="match-header" style="cursor:pointer" onclick="toggleMatch('${matchId}')">
        ${buildMatchHeader(away, home, gameTime)}
      </div>
      <button id="btn_${matchId}" onclick="toggleMatch('${matchId}')" style="display:block;margin:0 0 0.75rem;background:#000;color:#fff;border:1px solid #fff;padding:6px 14px;font-family:'Barlow Condensed',sans-serif;font-weight:600;font-size:13px;letter-spacing:0.06em;border-radius:3px;cursor:pointer">${cache[matchId] ? '✓ Voir les stats' : '▼ Voir les stats'}</button>
      <div id="mstatus_${matchId}" class="note" style="margin:0 0 0.75rem"></div>
      <div id="body_${matchId}" style="display:none">
        <div id="tabs_${matchId}" class="team-tabs"></div>
        <div id="content_${matchId}"></div>
      </div>`;
    container.appendChild(section);
  }

  setStatus(`✓ ${games.length} match${games.length>1?'s':''} — clique sur un match pour charger ses stats · ${dateStr}`, false);
  btn.disabled = false;
  btn.textContent = '↻ Actualiser';
}

// Init date display
document.getElementById('header-date').textContent = fmt(today());
