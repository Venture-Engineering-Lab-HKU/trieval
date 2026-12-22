// Prepares LibreOffice for the one function that turns PowerPoint decks into
// PDFs (src/app/api/decks/convert). No server is involved: LibreOffice runs
// inside that Vercel function.
//
// It runs before `next build`, and only does work on the Linux build machine
// (Vercel). There it fetches the official LibreOffice build from The Document
// Foundation, keeps what a presentation needs, collects the system libraries
// and fonts it uses, and writes:
//
//   lo/lo.pack.br      LibreOffice itself, packed; the function unpacks it into /tmp on first use
//   lo/static/syslib   system libraries, as plain files
//   lo/static/fonts    Noto Sans CJK (Chinese, Japanese, Korean) in two weights
//   lo/manifest.json   what was prepared
//
// A deploy never fails because of this script. If anything goes wrong it says
// so in the build log ("[convert-build] LibreOffice was not prepared") and
// PowerPoint decks are then read directly instead (lib/media/pptx.ts).
//
// Measured on 22 December 2026 (Vercel preview builds): 203 MB shipped, under
// the 250 MB function limit; unpack 3 s on first use; a 14-slide deck in 1.2 s
// at 217 MB; a 33 MB deck of 30 photo slides in 17.5 s at 656 MB.
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

export const LIBREOFFICE = {
  // The official stable build. Change the version here, deploy a preview, and check the log.
  version: '26.8.3',
  url: (version) => `https://download.documentfoundation.org/libreoffice/stable/${version}/rpm/x86_64/LibreOffice_${version}_Linux_x86-64_rpm.tar.gz`,
  // Parts a headless conversion of a presentation never needs. The word
  // processor, spreadsheet and scripting libraries stay: without them
  // LibreOffice refuses every deck ("source file could not be loaded").
  skipPackages: /(kde|gnome|-dict-|onlineupdate|firebird|postgresql|librelogo|pyuno|python-script|extension-|mailmerge|-base-|-math-|-writer-|-calc-|beanshell|javascript-script|report-builder|freedesktop|xsltfilter|-sdk-|nlpsolver|mediawiki)/,
  removeFolders: ['help', 'readmes', 'share/gallery', 'share/template', 'share/wizards', 'share/autotext', 'share/Scripts', 'share/xdg', 'share/extensions'],
  // Icon sets other than the default one.
  removeFiles: /^share\/config\/images_(?!colibre\.zip)/,
  // Window code for desktops that are not there, and video.
  removeLibraries: /^(libvclplug_(gtk|kf|qt)|libavmediagst|libavmediaqt|python-core)/,
  // Libraries LibreOffice loads, installed on the build machine so they can be copied.
  systemPackages: 'cpio strace libX11 libXext libXrender libXinerama libXrandr libSM libICE libxcb fontconfig freetype cairo cups-libs dbus-libs nss nspr nss-util libxml2 libxslt glib2 harfbuzz libpng libjpeg-turbo expat zlib libuuid libxkbcommon lcms2 libtiff libwebp graphite2 google-noto-sans-cjk-ttc-fonts',
  // The C library itself must come from the machine the function runs on.
  neverCopy: /^(libc|libm|libdl|libpthread|librt|libutil|libresolv|ld-linux-x86-64|linux-vdso)\.so/,
  // LibreOffice ships 128 font files; keep the families that stand in for the fonts decks are written in.
  keepFonts: /^(Liberation|Carlito|Caladea|DejaVuSans|DejaVuSerif|NotoSans-|NotoSerif-|OpenSans|opens___)/i,
  cjkFonts: ['NotoSansCJK-Regular.ttc', 'NotoSansCJK-Bold.ttc'],
  brotliQuality: 6,
}

const log = (...args) => console.log('[convert-build]', ...args)

export function prepareLibreOffice({ cwd = process.cwd(), sample = null } = {}) {
  const sh = (command) => execSync(command, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 1 << 28, shell: '/bin/bash' })
  const quiet = (command) => { try { return sh(command) } catch (error) { return `FAILED: ${String(error.stderr || error.message).slice(0, 300)}` } }
  const megabytes = (target) => Number(quiet(`du -sm ${target} | cut -f1`).trim()) || 0
  const out = path.join(cwd, 'lo'), work = '/tmp/lo-build', root = `${work}/root`
  const cache = path.join(cwd, '.next/cache/libreoffice', LIBREOFFICE.version)

  // A build that already prepared this version keeps it in Next's build cache.
  if (fs.existsSync(`${cache}/manifest.json`) && fs.existsSync(`${cache}/lo.pack.br`)) {
    fs.rmSync(out, { recursive: true, force: true })
    sh(`cp -r ${cache} ${out}`)
    log(`LibreOffice ${LIBREOFFICE.version} taken from the build cache (${megabytes(out)} MB)`)
    return true
  }

  fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(root, { recursive: true })
  let started = Date.now()
  sh(`curl -sSfL --retry 3 -o ${work}/lo.tar.gz ${LIBREOFFICE.url(LIBREOFFICE.version)}`)
  sh(`mkdir -p ${work}/rpm && tar -xzf ${work}/lo.tar.gz -C ${work}/rpm --strip-components=1`)
  log(`downloaded LibreOffice ${LIBREOFFICE.version} (${Math.round(fs.statSync(`${work}/lo.tar.gz`).size / 1048576)} MB) in ${Date.now() - started} ms`)
  quiet(`dnf install -y --setopt=install_weak_deps=False --setopt=strict=0 ${LIBREOFFICE.systemPackages}`)

  for (const name of fs.readdirSync(`${work}/rpm/RPMS`).filter((file) => file.endsWith('.rpm') && !LIBREOFFICE.skipPackages.test(file))) {
    sh(`cd ${root} && rpm2cpio ${work}/rpm/RPMS/${name} | cpio -idm --quiet 2>/dev/null`)
  }
  const install = fs.readdirSync(`${root}/opt`).find((name) => name.startsWith('libreoffice'))
  const home = `${root}/opt/${install}`, program = `${home}/program`
  for (const folder of LIBREOFFICE.removeFolders) fs.rmSync(`${home}/${folder}`, { recursive: true, force: true })
  for (const name of fs.readdirSync(`${home}/share/config`)) if (LIBREOFFICE.removeFiles.test(`share/config/${name}`)) fs.rmSync(`${home}/share/config/${name}`, { force: true })
  for (const name of fs.readdirSync(program)) if (LIBREOFFICE.removeLibraries.test(name)) fs.rmSync(`${program}/${name}`, { recursive: true, force: true })
  const fonts = `${home}/share/fonts/truetype`
  for (const name of fs.readdirSync(fonts)) if (!LIBREOFFICE.keepFonts.test(name)) fs.rmSync(`${fonts}/${name}`, { force: true })

  // System libraries: first the ones LibreOffice's files name.
  fs.mkdirSync(`${root}/syslib`, { recursive: true })
  const copyLibrary = (file) => {
    const name = path.basename(file)
    if (LIBREOFFICE.neverCopy.test(name) || fs.existsSync(`${root}/syslib/${name}`) || file.startsWith(work)) return false
    try { fs.copyFileSync(fs.realpathSync(file), `${root}/syslib/${name}`); return true } catch { return false }
  }
  for (const file of [`${program}/soffice.bin`, ...fs.readdirSync(program).filter((name) => /\.so(\.|$)/.test(name)).map((name) => `${program}/${name}`)]) {
    for (const line of quiet(`LD_LIBRARY_PATH=${program} ldd ${file} 2>/dev/null`).split('\n')) {
      const found = line.match(/^\s*\S+ => (\/\S+)/)
      if (found) copyLibrary(found[1])
    }
  }

  // Chinese, Japanese and Korean: one family in two weights.
  fs.mkdirSync(`${root}/fonts`, { recursive: true })
  for (const name of LIBREOFFICE.cjkFonts) {
    const found = quiet(`find /usr/share/fonts -type f -name '${name}' 2>/dev/null | head -1`).trim()
    if (found.startsWith('/')) fs.copyFileSync(found, `${root}/fonts/${name}`)
  }
  if (!fs.readdirSync(`${root}/fonts`).length) log('no Chinese font was found on the build machine: Chinese text will not be drawn')
  fs.writeFileSync(`${root}/fonts.conf`, `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${root}/fonts</dir><dir>${fonts}</dir><cachedir>${work}/fontcache</cachedir></fontconfig>`)

  // Then the libraries it loads only while running, which reading its files cannot show (the security
  // libraries a PDF needs): watch one real conversion and copy every system library it opens. Without
  // them LibreOffice opens a deck inside the function but cannot write the PDF.
  const deck = sample || path.join(cwd, 'scripts/fixtures/convert-check.pptx')
  const env = `HOME=/tmp LD_LIBRARY_PATH=${root}/syslib:${program} FONTCONFIG_FILE=${root}/fonts.conf`
  const convert = (prefix = '') => quiet(`${env} timeout 180 ${prefix} ${program}/soffice.bin --headless --norestore --nolockcheck --nodefault -env:UserInstallation=file://${work}/profile --convert-to pdf --outdir ${work}/out ${deck} 2>&1`)
  convert() // The first start only sets up LibreOffice's profile (it exits with code 81).
  convert(`strace -f -e trace=openat,open -o ${work}/trace.log`)
  let loadedWhileRunning = 0
  if (fs.existsSync(`${work}/trace.log`)) for (const line of fs.readFileSync(`${work}/trace.log`, 'utf8').split('\n')) {
    const hit = line.match(/open(?:at)?\((?:AT_FDCWD, )?"(\/[^"]+\.so[^"]*)"[^)]*\)\s+= \d+/)
    if (hit && !/^\/(tmp|proc|sys|dev)\//.test(hit[1]) && copyLibrary(hit[1])) loadedWhileRunning += 1
  }
  // The security library checks itself against these files when it starts.
  for (const name of ['libsoftokn3.chk', 'libfreeblpriv3.chk', 'libfreebl3.chk', 'libnssdbm3.chk']) for (const dir of ['/usr/lib64', '/lib64']) if (fs.existsSync(`${dir}/${name}`)) copyLibrary(`${dir}/${name}`)

  // Proof, on this machine, with only the copied libraries and fonts.
  fs.rmSync(`${work}/out`, { recursive: true, force: true })
  started = Date.now()
  const result = convert()
  const pdf = `${work}/out/${path.basename(deck).replace(/\.[a-z]+$/i, '.pdf')}`
  if (!fs.existsSync(pdf) || fs.statSync(pdf).size < 1000) throw new Error(`the check conversion made no PDF: ${result.trim().slice(-300)}`)
  log(`check conversion made a ${Math.round(fs.statSync(pdf).size / 1024)} KB PDF in ${Date.now() - started} ms; ${fs.readdirSync(`${root}/syslib`).length} system libraries copied, ${loadedWhileRunning} of them found while running`)

  // Ship: libraries and Chinese fonts as plain files, LibreOffice itself packed.
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(`${out}/static`, { recursive: true })
  sh(`cp -r ${root}/syslib ${out}/static/syslib && cp -r ${root}/fonts ${out}/static/fonts`)
  for (const name of ['syslib', 'fonts', 'fonts.conf']) fs.rmSync(`${root}/${name}`, { recursive: true, force: true })
  const unpackedMb = megabytes(root)
  started = Date.now()
  // One line of JSON per entry, then the file's bytes; the whole stream compressed.
  const parts = []
  let files = 0
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name), relative = path.relative(root, full)
      if (entry.isSymbolicLink()) parts.push(Buffer.from(JSON.stringify({ p: relative, l: fs.readlinkSync(full) }) + '\n'))
      else if (entry.isDirectory()) walk(full)
      else if (entry.isFile()) { const data = fs.readFileSync(full); parts.push(Buffer.from(JSON.stringify({ p: relative, s: data.length, m: fs.statSync(full).mode & 0o777 }) + '\n'), data); files += 1 }
    }
  }
  walk(root)
  fs.writeFileSync(`${out}/lo.pack.br`, zlib.brotliCompressSync(Buffer.concat(parts), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: LIBREOFFICE.brotliQuality, [zlib.constants.BROTLI_PARAM_LGWIN]: 24 } }))
  const manifest = { version: LIBREOFFICE.version, install, files, unpackedMb, packedMb: megabytes(`${out}/lo.pack.br`), staticMb: megabytes(`${out}/static`), preparedAt: new Date().toISOString() }
  fs.writeFileSync(`${out}/manifest.json`, JSON.stringify(manifest, null, 2))
  log(`packed ${files} files, ${unpackedMb} MB -> ${manifest.packedMb} MB in ${Date.now() - started} ms; ${manifest.staticMb} MB of libraries and fonts as plain files`)
  fs.mkdirSync(path.dirname(cache), { recursive: true }); fs.rmSync(cache, { recursive: true, force: true })
  quiet(`cp -r ${out} ${cache}`)
  fs.rmSync(work, { recursive: true, force: true })
  return true
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.env.TRIEVAL_SKIP_LIBREOFFICE === '1') log('skipped (TRIEVAL_SKIP_LIBREOFFICE=1): PowerPoint decks will be read directly')
  else if (process.platform !== 'linux' || process.arch !== 'x64') log(`not prepared on ${process.platform} ${process.arch}: PowerPoint decks are read directly here; conversion runs on the deployed site`)
  else {
    try {
      prepareLibreOffice()
      log('LibreOffice is ready: PowerPoint decks will be converted to PDF')
    } catch (error) {
      fs.rmSync(path.join(process.cwd(), 'lo'), { recursive: true, force: true })
      log(`LibreOffice was not prepared (${String(error?.stderr || error?.message || error).replace(/\s+/g, ' ').slice(0, 400)}): PowerPoint decks will be read directly`)
    }
  }
}
