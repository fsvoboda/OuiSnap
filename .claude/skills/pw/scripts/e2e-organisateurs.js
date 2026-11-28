// Test de bout en bout OuiSnap, joué via le MCP Playwright (browser_run_code_unsafe, paramètre filename = .claude/skills/pw/scripts/e2e-organisateurs.js).
// Prérequis : `npm run local` (site + API PHP sur SQLite, port 8000, mot de passe admin : admin).
// Parcours : champ « E-mail des organisateurs » à plusieurs adresses (séparées par un point-virgule) : nettoyage et
// enregistrement, réaffichage à la réouverture, adresse invalide refusée avec son nom, plafond de 5, adresse seule,
// et message d'ouverture parti vers toutes les adresses en un seul envoi (journal .local/mails.log).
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
  const title = `Test organisateurs E2E ${Date.now().toString().slice(-6)}`;
  let admin, guest, journal;
  try {
    step("1. Admin : création d'un événement avec trois saisies dont un doublon et des majuscules");
    admin = await ctx.newPage(); watch(admin, 'admin');
    await ctx.clearCookies();
    await admin.goto(`${BASE}/admin/`);
    await admin.locator('#password').fill('admin');
    await admin.getByRole('button', { name: 'Se connecter' }).click();
    await admin.getByRole('button', { name: 'Nouvel événement' }).click();
    await admin.locator('#kind').selectOption('autre');
    await admin.locator('#title').fill(title);
    await admin.locator('#organizerName').fill('Julie et Enzo');
    const field = admin.locator('#organizerEmail');
    expect((await field.getAttribute('type')) === 'text', 'le champ accepte le point-virgule (type texte, pas e-mail)');
    expect(((await field.getAttribute('placeholder')) || '').includes(';'), 'le texte d\'exemple montre deux adresses séparées par un point-virgule');
    await field.fill('Julie@Exemple.fr ; enzo@exemple.fr; julie@exemple.fr');
    const today = new Date(); today.setHours(0, 0, 0, 0);
    await admin.locator('#startsAt').fill(local(today));
    await admin.locator('#maxPhotos').fill('10');
    await admin.screenshot({ path: `${SHOTS}/organisateurs-1-saisie.png` });
    await admin.getByRole('button', { name: "Créer l'événement" }).click();
    const heading = () => admin.getByText(title, { exact: true }).first();
    await heading().waitFor({ timeout: 10000 });
    expect(true, "l'événement est créé malgré la saisie en majuscules, avec espaces et doublon");

    const openEdit = async () => {
      await admin.reload();
      await heading().waitFor({ timeout: 10000 });
      await heading().locator('xpath=ancestor::*[.//button[contains(., "Modifier")]][1]').getByRole('button', { name: 'Modifier' }).click();
      await field.waitFor();
    };
    // Enregistre ; renvoie le statut de la réponse du serveur et le texte visible dans la fiche.
    const save = async (value) => {
      await field.fill(value);
      const [resp] = await Promise.all([
        admin.waitForResponse(isApi('admin-event-save'), { timeout: 15000 }),
        admin.getByRole('button', { name: 'Enregistrer', exact: true }).click(),
      ]);
      const status = resp.status();
      if (status === 200) await heading().waitFor({ timeout: 10000 });
      else await admin.waitForTimeout(400);
      return { status, text: status === 200 ? '' : await admin.locator('body').innerText() };
    };

    step('2. Admin : réouverture de la fiche, les adresses sont nettoyées');
    await openEdit();
    const shown = await field.inputValue();
    expect(shown === 'julie@exemple.fr; enzo@exemple.fr', `réaffichées « ${shown} » (minuscules, doublon retiré, séparées par « ; »)`);
    await admin.screenshot({ path: `${SHOTS}/organisateurs-2-reaffichage.png` });

    step('3. Admin : une adresse invalide dans la liste est refusée en la nommant');
    let r = await save('julie@exemple.fr; pas-une-adresse; enzo@exemple.fr');
    expect(r.status === 422, `le serveur refuse (statut ${r.status})`);
    expect(r.text.includes("L'adresse « pas-une-adresse » ne semble pas valide."), 'le message nomme l\'adresse fautive : « L\'adresse « pas-une-adresse » ne semble pas valide. »');
    await admin.screenshot({ path: `${SHOTS}/organisateurs-3-adresse-invalide.png` });

    step('4. Admin : six adresses sont refusées, cinq passent, la virgule est acceptée');
    const six = Array.from({ length: 6 }, (_, i) => `orga${i + 1}@exemple.fr`);
    r = await save(six.join('; '));
    expect(r.status === 422, `six adresses : refusées (statut ${r.status})`);
    expect(r.text.includes('Indiquez 5 adresses e-mail au plus pour les organisateurs.'), 'le message annonce le plafond de 5 adresses');
    await admin.screenshot({ path: `${SHOTS}/organisateurs-4-six-adresses.png` });
    r = await save(six.slice(0, 5).join(', '));
    expect(r.status === 200, `cinq adresses séparées par des virgules : acceptées (statut ${r.status})`);
    await openEdit();
    const five = await field.inputValue();
    expect(five === six.slice(0, 5).join('; '), `cinq adresses réaffichées « ${five} »`);

    step('5. Admin : une seule adresse fonctionne toujours');
    r = await save('Seule@Exemple.fr');
    expect(r.status === 200, `une adresse : acceptée (statut ${r.status})`);
    await openEdit();
    const one = await field.inputValue();
    expect(one === 'seule@exemple.fr', `réaffichée « ${one} »`);

    step("6. Admin : retour aux deux adresses, puis le message d'ouverture part vers les deux");
    r = await save('julie@exemple.fr; enzo@exemple.fr');
    expect(r.status === 200, `deux adresses enregistrées (statut ${r.status})`);
    await openEdit();
    const two = await field.inputValue();
    expect(two === 'julie@exemple.fr; enzo@exemple.fr', `réaffichées « ${two} »`);
    // Le message d'ouverture est mis en file puis envoyé à la prochaine visite utile : une arrivée d'invité suffit.
    const cardOf = () => heading().locator('xpath=ancestor::*[.//button[contains(., "QR code et liens")]][1]');
    await admin.keyboard.press('Escape').catch(() => {});
    await admin.reload();
    await heading().waitFor({ timeout: 10000 });
    await cardOf().getByRole('button', { name: 'QR code et liens' }).click();
    const links = await cardOf().locator('p.select-all').allInnerTexts();
    const guestUrl = links.find((l) => l.includes('/e/'));
    expect(Boolean(guestUrl), `lien invité obtenu (${guestUrl})`);
    guest = await ctx.newPage(); watch(guest, 'invité');
    const code = new URL(guestUrl).searchParams.get('c');
    let block = '';
    for (let i = 0; i < 8 && !block; i++) {
      await guest.goto(guestUrl);
      await guest.waitForTimeout(500);
      journal = await ctx.newPage();
      await journal.goto('file:///Volumes/Mac500/DEV/OuiSnap-1/.local/mails.log');
      const text = await journal.locator('body').innerText();
      await journal.close(); journal = null;
      block = text.split(/-{40,}/).find((b) => b.includes(`« ${title} »`) && b.includes('Objet')) || '';
    }
    expect(Boolean(block), 'un message à propos de cet événement figure dans le journal des e-mails');
    const to = (block.match(/À : (.*)/) || [])[1];
    expect(to === 'julie@exemple.fr, enzo@exemple.fr', `le message d'ouverture est adressé « À : ${to} » (un seul envoi)`);
    expect(/album/i.test(block) && block.includes(code), `le message contient le lien et le code de l'album (${code})`);

    return { ok: true, title, log, errors };
  } catch (e) {
    const shots = {};
    for (const [n, p] of Object.entries({ admin, guest, journal })) {
      if (p) { try { await p.screenshot({ path: `${SHOTS}/echec-organisateurs-${n}.png` }); shots[n] = p.url(); } catch {} }
    }
    return { ok: false, title, error: String(e.message || e).slice(0, 1500), log, errors, shots };
  }
};

  // Enregistrement du résultat : ce code tourne dans le serveur Playwright, sans accès direct aux fichiers.
  // Le résultat passe donc par le stockage local d'une page, puis est rangé dans .playwright-mcp/dernier-organisateurs.json.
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
    test: 'organisateurs',
    date: `${debut.getFullYear()}-${String(debut.getMonth() + 1).padStart(2, '0')}-${String(debut.getDate()).padStart(2, '0')}`,
    debut: heure(debut),
    fin: heure(fin),
  });
  const fichier = '/Volumes/Mac500/DEV/OuiSnap-1/.playwright-mcp/dernier-organisateurs.json';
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
    test: 'organisateurs',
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
