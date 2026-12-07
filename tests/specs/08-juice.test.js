// Juice: sesler, animasyon katmanı, tema geçişi, hata geri bildirimi, ayarlar
module.exports = {
  name: 'juice',
  run: async ({ js, expect, wait, importFixture }) => {
    const sounds = await js('Object.keys(SOUNDS).filter((n) => { try { SOUNDS[n](); return false; } catch (e) { return true; } })');
    expect('all 15 UI sounds play without errors', sounds.length === 0 && (await js('Object.keys(SOUNDS).length')) === 15, sounds.join());

    await js("document.querySelector('.preset-card[data-preset=synthwave]').click()");
    await wait(600);
    expect('theme card switches the theme (after the pixel wipe)', (await js("getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()")) === '#120b2e');
    expect('chosen theme card is marked', (await js("document.querySelector('.preset-card.active').dataset.preset")) === 'synthwave');
    await js("document.querySelector('.preset-card[data-preset=neon]').click()");
    await wait(600);

    await importFixture('A');
    await wait(200);
    expect('new clips land with an animation', (await js("landedAt.size")) >= 1);
    await js('selectClip(null); setTime(8)');
    const fx = await js('splitAtPlayhead(); fxItems.length');
    expect('cutting starts the slash effect', fx > 0, fx);

    await js('selectClip(null); setTime(8.05); splitAtPlayhead()');
    expect('impossible cut -> red status + shake', await js("document.querySelector('#status').classList.contains('error') && document.querySelector('.statusbar').classList.contains('shake')"));

    // ayarlar
    await js("(() => { const c = document.querySelector('#prefAnimations'); c.checked = false; c.dispatchEvent(new Event('change')); })()");
    await wait(700);
    const off = await js("burstFx(100, 100); ({ items: fxItems.length, body: document.body.classList.contains('no-anim') })");
    expect('animations off -> no effects', off.items === 0 && off.body, JSON.stringify(off));
    await js("(() => { const c = document.querySelector('#prefAnimations'); c.checked = true; c.dispatchEvent(new Event('change')); })()");
    expect('settings are saved', (await js("JSON.parse(localStorage.getItem('pixelEditUiPrefs')).animations")) === true);
  }
};
