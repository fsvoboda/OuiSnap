// Test de bout en bout OuiSnap, joué via le MCP Playwright (browser_run_code_unsafe, paramètre filename = .claude/skills/pw/scripts/e2e-qualite.js).
// Prérequis : `npm run local` (site + API PHP sur SQLite, port 8000, mot de passe admin : admin).
// Parcours : réglage « Photos en haute qualité » d'un événement : décoché par défaut, enregistré, relu par l'invité,
// et taille réelle des photos importées par l'invité (2560 px en standard, 4096 px en haute qualité).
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
  const isApi = (name) => (r) => r.url().includes(`/api/${name}`);
  const ctx = page.context();
  const watch = (p, who) => {
    p.on('console', (m) => { if (m.type() === 'error') errors.push(`[${who}] ${m.text()}`); });
    p.on('pageerror', (e) => errors.push(`[${who}] ${e.message}`));
  };
  const title = `Test qualité E2E ${Date.now().toString().slice(-6)}`;
  let admin, guest;
  try {
    step("1. Admin : création d'un événement sans toucher à la case « Photos en haute qualité »");
    admin = await ctx.newPage(); watch(admin, 'admin');
    await ctx.clearCookies();
    await admin.goto(`${BASE}/admin/`);
    await admin.locator('#password').fill('admin');
    await admin.getByRole('button', { name: 'Se connecter' }).click();
    await admin.getByRole('button', { name: 'Nouvel événement' }).click();
    await admin.locator('#kind').selectOption('autre');
    await admin.locator('#title').fill(title);
    await admin.locator('#organizerName').fill('Léa et Tom');
    await admin.locator('#organizerEmail').fill('lea.tom@exemple.fr');
    const today = new Date(); today.setHours(0, 0, 0, 0);
    await admin.locator('#startsAt').fill(local(today));
    await admin.locator('#maxPhotos').fill('10');
    const box = admin.locator('#highQuality');
    expect(await admin.getByText('Photos en haute qualité', { exact: true }).isVisible(), 'case « Photos en haute qualité » présente dans le formulaire');
    expect((await box.isChecked()) === false, 'case décochée par défaut à la création');
    await admin.screenshot({ path: `${SHOTS}/qualite-1-formulaire.png` });
    await admin.getByRole('button', { name: "Créer l'événement" }).click();
    const heading = () => admin.getByText(title, { exact: true }).first();
    await heading().waitFor({ timeout: 10000 });
    const cardOf = () => heading().locator('xpath=ancestor::*[.//button[contains(., "QR code et liens")]][1]');
    await cardOf().getByRole('button', { name: 'QR code et liens' }).click();
    const links = await cardOf().locator('p.select-all').allInnerTexts();
    const guestUrl = links.find((l) => l.includes('/e/'));
    expect(Boolean(guestUrl), `lien invité obtenu (${guestUrl})`);

    step("2. Invité : réglage standard reçu à l'arrivée, photo importée réduite à 2560 px");
    guest = await ctx.newPage(); watch(guest, 'invité');
    await guest.setViewportSize({ width: 390, height: 844 });
    await guest.addInitScript(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 1280; canvas.height = 720;
      const c = canvas.getContext('2d');
      const draw = () => { c.fillStyle = '#386'; c.fillRect(0, 0, 1280, 720); c.fillStyle = '#fff'; c.font = 'bold 120px sans-serif'; c.fillText(new Date().toLocaleTimeString('fr-FR'), 200, 380); };
      draw(); setInterval(draw, 40);
      navigator.mediaDevices.getUserMedia = async () => canvas.captureStream(25);
    });
    const join = async () => {
      const [resp] = await Promise.all([guest.waitForResponse(isApi('join.php'), { timeout: 15000 }), guest.goto(guestUrl)]);
      return (await resp.json()).event;
    };
    let ev = await join();
    expect(ev.highQuality === false, `join.php renvoie highQuality=false pour un événement créé sans cocher la case (${ev.highQuality})`);
    await guest.getByRole('heading', { name: 'Connecté !' }).waitFor();
    await guest.locator('#name').fill('Camille');
    await guest.getByRole('button', { name: 'Commencer à photographier' }).click();
    await guest.waitForFunction(() => { const b = document.querySelector('button[aria-label="Prendre la photo"]'); return b && !b.disabled; }, null, { timeout: 10000 });
    // Grande image JPEG 6000x4000, fabriquée dans le navigateur (dégradé et motif pour ne pas être trop compressible).
    const b64 = await guest.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 6000; c.height = 4000;
      const g = c.getContext('2d');
      const grad = g.createLinearGradient(0, 0, 6000, 4000); grad.addColorStop(0, '#c33'); grad.addColorStop(1, '#36c');
      g.fillStyle = grad; g.fillRect(0, 0, 6000, 4000);
      g.fillStyle = '#fff'; g.font = 'bold 400px sans-serif'; g.fillText('6000 x 4000', 800, 2100);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(s);
    });
    const big = { name: 'grande.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') };
    const gallery = guest.locator('input[type=file][multiple]');
    const importBig = async () => {
      const [resp] = await Promise.all([guest.waitForResponse(isApi('upload'), { timeout: 60000 }), gallery.setInputFiles(big)]);
      expect(resp.status() === 200, 'photo importée envoyée au serveur');
    };
    const dims = async () => {
      const code = new URL(guestUrl).searchParams.get('c');
      const list = await guest.evaluate(async (code) => {
        // Le jeton de l'invité est gardé dans le stockage local du téléphone, sous le code de l'événement.
        const token = localStorage.getItem(`ouisnap:invite:${code}`);
        const body = new URLSearchParams({ token: token || '' });
        return (await (await fetch('/api/photos.php', { method: 'POST', body })).json()).photos;
      }, code);
      return list.map((p) => ({ id: p.id, w: p.width, h: p.height }));
    };
    await importBig();
    let photos = await dims();
    let last = photos[photos.length - 1];
    expect(photos.length === 1 && Math.max(last.w, last.h) === 2560, `en standard, la photo 6000x4000 arrive à ${last.w}x${last.h} (grand côté attendu : 2560)`);
    await guest.screenshot({ path: `${SHOTS}/qualite-2-invite-standard.png` });

    step('3. Admin : on coche la case, on enregistre, on rouvre la fiche');
    const openEdit = async () => {
      await admin.reload();
      await heading().waitFor({ timeout: 10000 });
      await heading().locator('xpath=ancestor::*[.//button[contains(., "Modifier")]][1]').getByRole('button', { name: 'Modifier' }).click();
      await box.waitFor();
    };
    await openEdit();
    expect((await box.isChecked()) === false, 'fiche rouverte : case toujours décochée');
    await box.check();
    await admin.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await heading().waitFor({ timeout: 10000 });
    await openEdit();
    expect((await box.isChecked()) === true, 'après enregistrement et réouverture de la fiche, la case est restée cochée');
    await admin.screenshot({ path: `${SHOTS}/qualite-3-case-cochee.png` });

    step("4. Invité : réglage haute qualité reçu, photo importée à 4096 px");
    ev = await join();
    expect(ev.highQuality === true, `join.php renvoie highQuality=true (${ev.highQuality})`);
    await guest.waitForFunction(() => { const b = document.querySelector('button[aria-label="Prendre la photo"]'); return b && !b.disabled; }, null, { timeout: 15000 });
    await importBig();
    photos = await dims();
    last = photos[photos.length - 1];
    expect(photos.length === 2 && Math.max(last.w, last.h) === 4096, `en haute qualité, la photo 6000x4000 arrive à ${last.w}x${last.h} (grand côté attendu : 4096)`);
    expect(last.w === 4096 && last.h === 2731, `proportions conservées (${last.w}x${last.h}, attendu 4096x2731)`);
    await guest.screenshot({ path: `${SHOTS}/qualite-4-invite-haute-qualite.png` });

    step('5. Admin : on décoche la case, le réglage revient à standard');
    await openEdit();
    await box.uncheck();
    await admin.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await heading().waitFor({ timeout: 10000 });
    await openEdit();
    expect((await box.isChecked()) === false, 'fiche rouverte : case décochée');
    ev = await join();
    expect(ev.highQuality === false, `join.php renvoie de nouveau highQuality=false (${ev.highQuality})`);
    await guest.waitForFunction(() => { const b = document.querySelector('button[aria-label="Prendre la photo"]'); return b && !b.disabled; }, null, { timeout: 15000 });
    await importBig();
    photos = await dims();
    last = photos[photos.length - 1];
    expect(photos.length === 3 && Math.max(last.w, last.h) === 2560, `retour en standard : la photo arrive à ${last.w}x${last.h} (grand côté attendu : 2560)`);
    await admin.screenshot({ path: `${SHOTS}/qualite-5-case-decochee.png` });

    return { ok: true, title, guestUrl, log, errors };
  } catch (e) {
    const shots = {};
    for (const [n, p] of Object.entries({ admin, guest })) {
      if (p) { try { await p.screenshot({ path: `${SHOTS}/echec-qualite-${n}.png` }); shots[n] = p.url(); } catch {} }
    }
    return { ok: false, title, error: String(e.message || e).slice(0, 1500), log, errors, shots };
  }
};

  // Enregistrement du résultat : ce code tourne dans le serveur Playwright, sans accès direct aux fichiers.
  // Le résultat passe donc par le stockage local d'une page, puis est rangé dans .playwright-mcp/dernier-qualite.json.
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
    test: 'qualite',
    date: `${debut.getFullYear()}-${String(debut.getMonth() + 1).padStart(2, '0')}-${String(debut.getDate()).padStart(2, '0')}`,
    debut: heure(debut),
    fin: heure(fin),
  });
  const fichier = '/Volumes/Mac500/DEV/OuiSnap-1/.playwright-mcp/dernier-qualite.json';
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
    test: 'qualite',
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
