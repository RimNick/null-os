/**
 * electron-builder afterPack hook (Windows only).
 * Sets the NULL icon and version metadata on NULL.exe with a pure-JS resource editor,
 * so Windows builds can be produced on Linux without Wine/rcedit.
 */
const path = require('node:path');
const fs = require('node:fs');

module.exports = async function afterPack(ctx) {
  if (ctx.electronPlatformName !== 'win32') return;
  const ResEdit = await import('resedit');
  const PELibrary = await import('pe-library');
  const exePath = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.exe`);
  const icoPath = path.join(__dirname, '..', '..', 'build', 'icon.ico');
  const version = ctx.packager.appInfo.version;
  const exe = PELibrary.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
  const res = PELibrary.NtExecutableResource.from(exe);
  const ico = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  const groupId = groups.length ? groups[0].id : 1;
  const lang = groups.length ? groups[0].lang : 1033;
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, groupId, lang, ico.icons.map((i) => i.data));
  const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0] ?? ResEdit.Resource.VersionInfo.createEmpty();
  const [a, b, c] = version.split('.').map(Number);
  vi.setFileVersion(a, b, c, 0, 1033);
  vi.setProductVersion(a, b, c, 0, 1033);
  vi.setStringValues({ lang: 1033, codepage: 1200 }, {
    FileDescription: 'NULL', ProductName: 'NULL', CompanyName: 'NULL', OriginalFilename: 'NULL.exe', InternalName: 'NULL',
    LegalCopyright: 'NULL (development prototype)', FileVersion: version, ProductVersion: version,
  });
  vi.outputToResourceEntries(res.entries);
  res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
  console.log(`  • afterPack: set icon and version ${version} on ${path.basename(exePath)}`);
};
