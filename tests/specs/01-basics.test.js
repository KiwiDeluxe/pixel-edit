// Uygulama açılıyor mu, temel arayüz parçaları yerinde mi?
module.exports = {
  name: 'basics',
  run: async ({ js, expect, wait }) => {
    await js('showStartScreen()');
    await wait(200);
    expect('start screen opens', await js("!document.querySelector('#startScreen').hidden"));
    await js('hideStartScreen()');

    expect('no project yet: tag says NO VIDEO', (await js("document.querySelector('#videoInfo').textContent")) === 'NO VIDEO');
    expect('15 theme cards', (await js("document.querySelectorAll('.preset-card').length")) === 15);

    const menus = await js("['fileMenu','editMenu','viewMenu','helpMenu'].map((id) => document.querySelectorAll('#' + id + ' .dropdown-item').length)");
    expect('FILE / EDIT / VIEW / HELP menus have items', menus.every((n) => n > 0), menus.join(','));

    const options = await js("['inEffect','outEffect','loopEffect'].map((p) => document.querySelector('[data-prop=' + p + ']').options.length)");
    expect('effect lists: 12 in, 11 out, 8 loop', options.join() === '12,11,8', options.join());

    expect('effect layer canvas exists', await js("!!document.querySelector('#fxLayer')"));
    expect('all js files loaded (init ran)', await js("typeof init === 'function' && typeof uiPrefs === 'object'"));
  }
};
