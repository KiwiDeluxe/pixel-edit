// .dmg dosyasının Finder'daki simgesini uygulama logosu yap (normalde standart disk simgesi görünür).
// macOS'un kendi NSWorkspace özelliğiyle (osascript / JavaScript for Automation) yapılır. `npm run dist` sonunda çalışır.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const icon = path.join(root, 'build', 'icon.png');
const dist = path.join(root, 'dist');
const dmgs = fs.readdirSync(dist).filter((file) => file.endsWith('.dmg')).map((file) => path.join(dist, file));

dmgs.forEach((dmg) => {
  const script = `
    ObjC.import('AppKit');
    const image = $.NSImage.alloc.initWithContentsOfFile(${JSON.stringify(icon)});
    $.NSWorkspace.sharedWorkspace.setIconForFileOptions(image, ${JSON.stringify(dmg)}, 0);
  `;
  const ok = execFileSync('osascript', ['-l', 'JavaScript', '-e', script]).toString().trim();
  console.log(`dmg icon: ${path.basename(dmg)} -> ${ok}`);
});
