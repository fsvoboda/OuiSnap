// Test de bout en bout OuiSnap, joué via le MCP Playwright (browser_run_code_unsafe, paramètre filename = .claude/skills/pw/scripts/e2e-affiche.js).
// Prérequis : `npm run local` (site + API PHP sur SQLite, port 8000, mot de passe admin : admin).
// Parcours : affiche A4 « PDF pour les murs » : présente à côté de « PDF pour les tables » pour un mariage, absente pour un baptême,
// téléchargement de ouisnap-affiche-<code>.pdf (une page A4), cartes de table toujours téléchargeables, largeur téléphone sans défilement horizontal.
async (page) => {
  const scenario = async (page) => {
  const BASE = 'http://localhost:8000';
  const SHOTS = '/Volumes/Mac500/DEV/OuiSnap-1/.playwright-mcp/e2e';
  const log = [];
  const errors = [];
  const step = (name) => log.push(name);
  const expect = (cond, msg) => { if (!cond) throw new Error('ÉCHEC — ' + msg); log.push('  ✓ ' + msg); };
  const pad = (n) => String(n).padStart(2, '0');
  const local = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const ctx = page.context();
  const watch = (p, who) => {
    p.on('console', (m) => { if (m.type() === 'error') errors.push(`[${who}] ${m.text()}`); });
    p.on('pageerror', (e) => errors.push(`[${who}] ${e.message}`));
  };
  const suffix = Date.now().toString().slice(-6);
  const titleM = `Test affiche E2E ${suffix} mariage`;
  const titleB = `Test affiche E2E ${suffix} bapteme`;
  let admin;
  try {
    admin = await ctx.newPage(); watch(admin, 'admin');
    await ctx.clearCookies();
    await admin.setViewportSize({ width: 1280, height: 900 });
    await admin.goto(`${BASE}/admin/`);
    await admin.locator('#password').fill('admin');
    await admin.getByRole('button', { name: 'Se connecter' }).click();
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const create = async (kind, title) => {
      await admin.getByRole('button', { name: 'Nouvel événement' }).click();
      await admin.locator('#kind').selectOption(kind);
      await admin.locator('#title').fill(title);
      await admin.locator('#organizerName').fill('Léa et Tom');
      await admin.locator('#organizerEmail').fill('lea.tom@exemple.fr');
      await admin.locator('#startsAt').fill(local(today));
      await admin.locator('#maxPhotos').fill('10');
      await admin.getByRole('button', { name: "Créer l'événement" }).click();
      await admin.getByText(title, { exact: true }).first().waitFor({ timeout: 10000 });
    };
    const cardOf = (title) => admin.getByText(title, { exact: true }).first().locator('xpath=ancestor::*[.//button[contains(., "QR code et liens")]][1]');
    const openLinks = async (title) => {
      const card = cardOf(title);
      await card.getByRole('button', { name: 'QR code et liens' }).click();
      return card;
    };
    const guestSection = (card) => card.locator('section', { hasText: 'QR code des invités' }).first();
    const download = async (button) => {
      const [dl] = await Promise.all([admin.waitForEvent('download', { timeout: 60000 }), button.click()]);
      const chunks = [];
      for await (const c of await dl.createReadStream()) chunks.push(c);
      return { name: dl.suggestedFilename(), buf: Buffer.concat(chunks) };
    };

    step("1. Admin : création d'un mariage et d'un baptême");
    await create('mariage', titleM);
    await create('bapteme', titleB);

    step('2. Mariage : « PDF pour les murs » à côté de « PDF pour les tables »');
    let card = await openLinks(titleM);
    const section = guestSection(card);
    const links = await card.locator('p.select-all').allInnerTexts();
    const guestUrl = links.find((l) => l.includes('/e/'));
    const code = new URL(guestUrl).searchParams.get('c') || guestUrl.split('/e/')[1];
    expect(Boolean(guestUrl), `lien invité obtenu (${guestUrl}), code ${code}`);
    const tables = section.getByRole('button', { name: /PDF pour les tables/ });
    const murs = section.getByRole('button', { name: /PDF pour les murs/ });
    await murs.waitFor({ timeout: 10000 });
    expect(await tables.isVisible() && await murs.isVisible(), 'les boutons « PDF pour les tables » et « PDF pour les murs » sont visibles');
    const bt = await tables.boundingBox(); const bm = await murs.boundingBox();
    expect(Math.abs(bt.y - bm.y) < 6 && bm.x > bt.x, `« PDF pour les murs » est sur la même ligne, à droite de « PDF pour les tables » (y ${Math.round(bt.y)} / ${Math.round(bm.y)})`);
    expect(await section.getByText('PDF pour les murs : à imprimer en A4').isVisible(), 'la note d’impression de l’affiche est affichée');
    await section.scrollIntoViewIfNeeded();
    await section.screenshot({ path: `${SHOTS}/affiche-1-bloc-ordinateur.png` });

    step('3. Mariage : clic sur « PDF pour les murs », téléchargement de l’affiche');
    const aff = await download(murs);
    expect(aff.name === `ouisnap-affiche-${code}.pdf`, `fichier téléchargé : ${aff.name} (attendu ouisnap-affiche-${code}.pdf)`);
    const txt = aff.buf.toString('latin1');
    expect(txt.startsWith('%PDF-'), `c’est un PDF (${aff.buf.length} octets)`);
    const pages = (txt.match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
    expect(pages === 1, `une seule page (${pages})`);
    const mb = txt.match(/\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/);
    const w = mb ? parseFloat(mb[3]) - parseFloat(mb[1]) : 0; const h = mb ? parseFloat(mb[4]) - parseFloat(mb[2]) : 0;
    expect(Math.abs(w - 595) < 3 && Math.abs(h - 842) < 3, `format A4 : ${w.toFixed(1)} × ${h.toFixed(1)} pt (attendu 595 × 842)`);
    expect(/\/Subtype\s*\/Image/.test(txt), 'la page contient une image (le dessin de l’affiche avec ses QR codes)');

    step('4. Mariage : les cartes de table se téléchargent toujours');
    const cartes = await download(tables);
    expect(cartes.name === `ouisnap-tables-${code}.pdf`, `fichier téléchargé : ${cartes.name}`);
    const t2 = cartes.buf.toString('latin1');
    const p2 = (t2.match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
    expect(t2.startsWith('%PDF-') && p2 === 2, `PDF valide de ${p2} pages (carte + dos)`);
    expect(cartes.name !== aff.name, 'ce n’est pas le fichier de l’affiche');

    step('5. Baptême : pas de bouton « PDF pour les murs »');
    const card2 = await openLinks(titleB);
    const section2 = guestSection(card2);
    await section2.getByRole('button', { name: /PDF pour les tables/ }).waitFor({ timeout: 10000 });
    expect(await section2.getByRole('button', { name: /PDF pour les murs/ }).count() === 0, 'aucun bouton « PDF pour les murs » sur un baptême');
    expect(await section2.getByRole('button', { name: /PDF pour les tables/ }).isVisible(), '« PDF pour les tables » reste présent');
    await section2.scrollIntoViewIfNeeded();
    await section2.screenshot({ path: `${SHOTS}/affiche-2-bapteme.png` });

    step('6. Largeur téléphone (390 px) : pas de défilement horizontal');
    await admin.setViewportSize({ width: 390, height: 844 });
    await admin.waitForTimeout(500);
    // Ouvrir le bloc du baptême a pu refermer celui du mariage : on le rouvre au besoin.
    if (!(await murs.isVisible().catch(() => false))) await openLinks(titleM);
    await murs.waitFor({ timeout: 10000 });
    await section.scrollIntoViewIfNeeded();
    const widths = await admin.evaluate(() => ({ doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, win: window.innerWidth }));
    expect(widths.doc <= widths.win && widths.body <= widths.win, `pas de défilement horizontal (page ${widths.doc}, corps ${widths.body}, fenêtre ${widths.win})`);
    const sb = await section.boundingBox();
    expect(sb.x >= 0 && sb.x + sb.width <= 390 + 1, `le bloc tient dans l’écran (x ${Math.round(sb.x)}, largeur ${Math.round(sb.width)})`);
    const mb2 = await murs.boundingBox();
    expect(mb2.x >= 0 && mb2.x + mb2.width <= 390, 'le bouton « PDF pour les murs » est entièrement visible');
    await section.screenshot({ path: `${SHOTS}/affiche-3-bloc-telephone.png` });

    return { ok: true, title: titleM, guestUrl, log, errors };
  } catch (e) {
    const shots = {};
    for (const [n, p] of Object.entries({ admin })) {
      if (p) { try { await p.screenshot({ path: `${SHOTS}/echec-affiche-${n}.png` }); shots[n] = p.url(); } catch {} }
    }
    return { ok: false, title: titleM, error: String(e.message || e).slice(0, 1500), log, errors, shots };
  }
};

  // Enregistrement du résultat : ce code tourne dans le serveur Playwright, sans accès direct aux fichiers.
  // Le résultat passe donc par le stockage local d'une page, puis est rangé dans .playwright-mcp/dernier-affiche.json.
  const heure = (d) => [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
  const debut = new Date();
  let resultat;
  try {
    resultat = await scenario(page);
  } catch (e) {
    resultat = { ok: false, error: String(e.message || e).slice(0, 1500), log: [], errors: [] };
  }
  const fin = new Date();
  Object.assign(resultat, {
    test: 'affiche',
    date: `${debut.getFullYear()}-${String(debut.getMonth() + 1).padStart(2, '0')}-${String(debut.getDate()).padStart(2, '0')}`,
    debut: heure(debut),
    fin: heure(fin),
  });
  const fichier = '/Volumes/Mac500/DEV/OuiSnap-1/.playwright-mcp/dernier-affiche.json';
  let enregistre = fichier;
  const feuille = await page.context().newPage();
  try {
    // Le résultat est posé dans le stockage local d'une page du site, puis Playwright écrit l'état du navigateur dans le fichier.
    await feuille.goto('http://localhost:8000/mentions-legales/');
    await feuille.evaluate((texte) => localStorage.setItem('pw-resultat', texte), JSON.stringify(resultat));
    await page.context().clearCookies();
    await page.context().storageState({ path: fichier });
    await feuille.evaluate(() => localStorage.removeItem('pw-resultat'));
  } catch (e) {
    enregistre = 'ÉCHEC de l\'enregistrement : ' + String(e.message || e).slice(0, 200);
  }
  for (const onglet of page.context().pages()) if (onglet !== page) await onglet.close().catch(() => {});
  // Réponse volontairement courte : le détail est dans le fichier enregistré.
  const lignes = resultat.log || [];
  return {
    test: 'affiche',
    ok: resultat.ok === true,
    debut: resultat.debut,
    fin: resultat.fin,
    etapes: lignes.filter((l) => !l.startsWith('  ')).length,
    controles: lignes.filter((l) => /^\s*✓/.test(l)).length,
    constats: lignes.filter((l) => /^\s*✗/.test(l)),
    error: resultat.error || null,
    derniereEtape: lignes.filter((l) => !l.startsWith('  ')).pop() || null,
    errors: resultat.errors || [],
    enregistre,
  };
}
