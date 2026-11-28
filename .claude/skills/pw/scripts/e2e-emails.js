// Test de bout en bout OuiSnap, joué via le MCP Playwright (browser_run_code_unsafe, paramètre filename = .claude/skills/pw/scripts/e2e-emails.js).
// Prérequis : `npm run local` (site + API PHP sur SQLite, port 8000, mot de passe admin : admin), après `base-locale.sh mdp`
// (le test demande un lien « mot de passe oublié » : il compte dans le plafond de trois demandes par heure).
// Parcours : journal « E-mails envoyés » de l'administration. Un événement de test à deux adresses d'organisateurs ; un invité
// laisse son e-mail (bienvenue) ; le message d'ouverture part aux deux organisateurs ; un « mot de passe oublié » ; l'admin
// retrouve chaque message (type, événement, destinataires, état), filtre par événement, lien de la bulle, retour, affichage
// 390 px sans défilement horizontal ; suppression de l'événement : ses lignes disparaissent du journal.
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
    p.on('console', (m) => { if (m.type() === 'error' && !/status of (401|429)/.test(m.text())) errors.push(`[${who}] ${m.text()}`); });
    p.on('pageerror', (e) => errors.push(`[${who}] ${e.message}`));
  };
  const title = `Test emails E2E ${Date.now().toString().slice(-6)}`;
  const ORGAS = 'julie@exemple.fr, enzo@exemple.fr';
  let admin, guest;
  // Journal lu directement dans l'API admin (cookie de session partagé avec le contexte).
  const fetchMails = async (eventId) => {
    const r = await ctx.request.post(`${BASE}/api/admin-mails.php`, { form: eventId ? { eventId: String(eventId) } : {} });
    return r.json();
  };
  try {
    step("1. Admin : « mot de passe oublié » demandé depuis l'écran de connexion");
    admin = await ctx.newPage(); watch(admin, 'admin');
    await ctx.clearCookies();
    await admin.goto(`${BASE}/admin/`);
    const forgot = admin.getByRole('button', { name: 'Mot de passe oublié ?' });
    await forgot.waitFor({ timeout: 10000 });
    const [forgotResp] = await Promise.all([admin.waitForResponse((r) => r.url().includes('/api/admin-forgot'), { timeout: 10000 }), forgot.click()]);
    expect(forgotResp.status() === 200, `le lien de réinitialisation est envoyé (statut ${forgotResp.status()})`);

    step('2. Admin : connexion et création d\'un événement à deux adresses d\'organisateurs');
    await admin.reload();
    await admin.locator('#password').fill('admin');
    await admin.getByRole('button', { name: 'Se connecter' }).click();
    await admin.getByRole('button', { name: 'Nouvel événement' }).click();
    await admin.locator('#kind').selectOption('autre');
    await admin.locator('#title').fill(title);
    await admin.locator('#organizerName').fill('Julie et Enzo');
    await admin.locator('#organizerEmail').fill('julie@exemple.fr; enzo@exemple.fr');
    const today = new Date(); today.setHours(0, 0, 0, 0);
    await admin.locator('#startsAt').fill(local(today));
    await admin.locator('#maxPhotos').fill('10');
    await admin.getByRole('button', { name: "Créer l'événement" }).click();
    const heading = () => admin.getByText(title, { exact: true }).first();
    await heading().waitFor({ timeout: 10000 });
    const cardOf = () => heading().locator('xpath=ancestor::*[.//button[contains(., "QR code et liens")]][1]');
    await cardOf().getByRole('button', { name: 'QR code et liens' }).click();
    const links = await cardOf().locator('p.select-all').allInnerTexts();
    const guestUrl = links.find((l) => l.includes('/e/'));
    expect(Boolean(guestUrl), `événement créé, lien invité obtenu (${guestUrl})`);

    step("3. Invité : il laisse son e-mail (message de bienvenue)");
    guest = await ctx.newPage(); watch(guest, 'invité');
    await guest.setViewportSize({ width: 390, height: 844 });
    await guest.addInitScript(() => {
      const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 360;
      canvas.getContext('2d').fillRect(0, 0, 640, 360);
      navigator.mediaDevices.getUserMedia = async () => canvas.captureStream(5);
    });
    await guest.goto(guestUrl);
    await guest.getByRole('heading', { name: 'Connecté !' }).waitFor();
    await guest.locator('#name').fill('Camille');
    await guest.locator('#email').fill('camille.invite@exemple.fr');
    await guest.getByRole('button', { name: 'Commencer à photographier' }).click();
    await guest.getByRole('button', { name: 'Prendre la photo' }).waitFor({ timeout: 15000 });
    expect(true, "l'invité est entré dans l'album avec son e-mail");

    step("4. Le message d'ouverture part aux deux organisateurs");
    let data = { mails: [] };
    let mine = [];
    for (let i = 0; i < 10; i++) {
      await guest.goto(guestUrl);
      await guest.waitForTimeout(600);
      data = await fetchMails();
      mine = data.mails.filter((m) => m.eventTitle === title);
      if (mine.some((m) => m.kind === 'open_organizer')) break;
    }
    expect(mine.some((m) => m.kind === 'open_organizer'), "un message d'ouverture est inscrit au journal");
    expect(mine.some((m) => m.kind === 'welcome'), 'un message de bienvenue est inscrit au journal');
    const eventId = mine[0].eventId;

    step('5. Admin : la page « E-mails envoyés » ouverte par le bouton');
    await admin.reload();
    await heading().waitFor({ timeout: 10000 });
    await admin.getByRole('button', { name: 'E-mails envoyés' }).click();
    await admin.getByRole('heading', { name: 'E-mails envoyés' }).waitFor({ timeout: 10000 });
    expect((await admin.locator('body').innerText()).includes('Le journal commence le 28 novembre 2026'), 'le texte « Le journal commence le 28 novembre 2026… » est affiché');
    const card = (kind) => admin.locator('li').filter({ hasText: `Événement : ${title}` }).filter({ hasText: kind });
    await card('Bienvenue (invité)').first().waitFor({ timeout: 10000 });
    const welcome = card('Bienvenue (invité)').first();
    const wt = await welcome.innerText();
    expect(wt.includes('À : camille.invite@exemple.fr') && wt.includes('Envoyé'), 'bienvenue : bon type, destinataire camille.invite@exemple.fr, état « Envoyé »');
    const open = card('Ouverture (organisateurs)').first();
    await open.waitFor({ timeout: 10000 });
    const ot = await open.innerText();
    expect(ot.includes(`À : ${ORGAS}`) && ot.includes('Envoyé'), `ouverture : les deux organisateurs dans une même ligne (À : ${ORGAS}), état « Envoyé »`);
    expect(ot.includes(`Événement : ${title}`), "ouverture : l'événement est nommé");
    const wh = wt.match(/\d{1,2} \S+ \d{4}/);
    expect(Boolean(wh), `la date (heure de Paris) figure sur la carte (${wh && wh[0]})`);
    const reset = admin.locator('li').filter({ hasText: 'Mot de passe oublié' }).first();
    await reset.waitFor({ timeout: 10000 });
    const rt = await reset.innerText();
    expect(rt.includes('Envoyé') && rt.includes('Événement : —') && /admin@exemple\.fr|secours@exemple\.fr/.test(rt), 'mot de passe oublié : type en clair, sans événement (« — »), destinataire administrateur, état « Envoyé »');
    await admin.screenshot({ path: `${SHOTS}/emails-1-journal.png` });

    step("6. Admin : le filtre par événement ne garde que les messages de l'événement");
    const allCount = await admin.locator('main ul > li').count();
    await admin.locator('select').selectOption({ label: title });
    await admin.waitForTimeout(1200);
    const filtered = await admin.locator('main ul > li').allInnerTexts();
    expect(filtered.length >= 2 && filtered.length < allCount, `${filtered.length} message(s) gardé(s) sur ${allCount}`);
    expect(filtered.every((t) => t.includes(`Événement : ${title}`)), "tous les messages affichés sont ceux de l'événement");
    expect(!filtered.some((t) => t.includes('Mot de passe oublié')), 'le mot de passe oublié (sans événement) a disparu de la liste');
    await admin.screenshot({ path: `${SHOTS}/emails-2-filtre.png` });

    step('7. Admin : le bouton retour ramène à la liste, la bulle d\'état mène à la même page');
    await admin.getByRole('button', { name: 'Retour à la liste des événements' }).click();
    await admin.getByRole('heading', { name: 'Événements' }).waitFor({ timeout: 10000 });
    expect(await heading().isVisible(), 'retour à la liste des événements');
    await admin.getByRole('button', { name: /Voir le détail/ }).click();
    await admin.getByRole('button', { name: 'Voir les e-mails' }).click();
    await admin.getByRole('heading', { name: 'E-mails envoyés' }).waitFor({ timeout: 10000 });
    await card('Ouverture (organisateurs)').first().waitFor({ timeout: 10000 });
    expect(await admin.locator('select').inputValue() === '', 'le lien « Voir les e-mails » ouvre la même page, tous événements');

    step('8. Affichage en largeur téléphone (390 px)');
    await admin.setViewportSize({ width: 390, height: 844 });
    await admin.waitForTimeout(500);
    const widths = await admin.evaluate(() => ({ doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, win: window.innerWidth }));
    expect(widths.doc <= widths.win && widths.body <= widths.win, `pas de défilement horizontal (page ${widths.doc} px pour ${widths.win} px de large)`);
    await admin.screenshot({ path: `${SHOTS}/emails-3-telephone.png` });

    step("9. Admin : suppression de l'événement, ses lignes disparaissent du journal");
    await admin.getByRole('button', { name: 'Retour à la liste des événements' }).click();
    await heading().waitFor({ timeout: 10000 });
    await admin.getByRole('button', { name: `Supprimer ${title}` }).click();
    await admin.getByRole('button', { name: 'Supprimer définitivement' }).click();
    await admin.getByText(title, { exact: true }).waitFor({ state: 'detached', timeout: 10000 });
    data = await fetchMails();
    expect(!data.mails.some((m) => m.eventId === eventId || m.eventTitle === title), `plus aucune ligne de l'événement ${eventId} dans le journal`);
    expect(data.mails.some((m) => m.kind === 'admin_reset'), 'les messages sans événement (mot de passe oublié) restent');
    await admin.getByRole('button', { name: 'E-mails envoyés' }).click();
    await admin.getByRole('heading', { name: 'E-mails envoyés' }).waitFor();
    await admin.waitForTimeout(800);
    expect(!(await admin.locator('body').innerText()).includes(title), 'la page du journal ne montre plus rien de cet événement');

    return { ok: true, title, log, errors };
  } catch (e) {
    const shots = {};
    for (const [n, p] of Object.entries({ admin, guest })) {
      if (p) { try { await p.screenshot({ path: `${SHOTS}/echec-emails-${n}.png` }); shots[n] = p.url(); } catch {} }
    }
    return { ok: false, title, error: String(e.message || e).slice(0, 1500), log, errors, shots };
  }
};

  // Enregistrement du résultat : ce code tourne dans le serveur Playwright, sans accès direct aux fichiers.
  // Le résultat passe donc par le stockage local d'une page, puis est rangé dans .playwright-mcp/dernier-emails.json.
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
    test: 'emails',
    date: `${debut.getFullYear()}-${String(debut.getMonth() + 1).padStart(2, '0')}-${String(debut.getDate()).padStart(2, '0')}`,
    debut: heure(debut),
    fin: heure(fin),
  });
  const fichier = '/Volumes/Mac500/DEV/OuiSnap-1/.playwright-mcp/dernier-emails.json';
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
    test: 'emails',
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
