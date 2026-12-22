import assert from 'node:assert/strict'
import test from 'node:test'
import { deflateRawSync } from 'node:zlib'
import { loadWebSource } from './test-support/load-web-source.mjs'

const pptx = loadWebSource('lib/media/pptx.ts')
const materials = loadWebSource('lib/workspace/materials.ts')
const { questionPanelMaterial } = loadWebSource('lib/evaluation-agent/question-panel/job.ts')
const { deckSlides, findQuote } = loadWebSource('lib/evaluation-agent/question-panel/writer.ts')

// A real zip, written here so the test needs no fixture file: the first entry
// is stored, the rest are deflated, as PowerPoint writes them.
function zip(files) {
  const encoder = new TextEncoder(), locals = [], central = []
  let offset = 0
  Object.entries(files).forEach(([name, content], index) => {
    const raw = typeof content === 'string' ? encoder.encode(content) : content
    const method = index === 0 ? 0 : 8
    const data = method ? new Uint8Array(deflateRawSync(raw)) : raw
    const nameBytes = encoder.encode(name)
    const header = (signature, extra) => {
      const bytes = new Uint8Array(extra), view = new DataView(bytes.buffer)
      view.setUint32(0, signature, true)
      return { bytes, view }
    }
    const local = header(0x04034b50, 30)
    local.view.setUint16(8, method, true); local.view.setUint32(18, data.length, true); local.view.setUint32(22, raw.length, true); local.view.setUint16(26, nameBytes.length, true)
    const entry = header(0x02014b50, 46)
    entry.view.setUint16(10, method, true); entry.view.setUint32(20, data.length, true); entry.view.setUint32(24, raw.length, true); entry.view.setUint16(28, nameBytes.length, true); entry.view.setUint32(42, offset, true)
    locals.push(local.bytes, nameBytes, data); central.push(entry.bytes, nameBytes)
    offset += 30 + nameBytes.length + data.length
  })
  const centralSize = central.reduce((sum, part) => sum + part.length, 0)
  const end = new Uint8Array(22), view = new DataView(end.buffer)
  view.setUint32(0, 0x06054b50, true); view.setUint16(8, Object.keys(files).length, true); view.setUint16(10, Object.keys(files).length, true); view.setUint32(12, centralSize, true); view.setUint32(16, offset, true)
  return Buffer.concat([...locals, ...central, end].map(part => Buffer.from(part)))
}

const rels = (items) => `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([id, type, target]) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`).join('')}</Relationships>`
const paragraph = (text) => `<a:p><a:r><a:rPr lang="en-US"/><a:t>${text}</a:t></a:r></a:p>`
const shape = (type, ...texts) => `<p:sp><p:nvSpPr><p:cNvPr id="2" name="x"/><p:nvPr>${type ? `<p:ph type="${type}"/>` : ''}</p:nvPr></p:nvSpPr><p:txBody><a:bodyPr/>${texts.map(paragraph).join('')}</p:txBody></p:sp>`
const slide = (body, attributes = '') => `<?xml version="1.0"?><p:sld xmlns:a="a" xmlns:p="p" xmlns:r="r"${attributes}><p:cSld><p:spTree>${body}</p:spTree></p:cSld></p:sld>`
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])

function deck(extra = {}) {
  return zip({
    '[Content_Types].xml': '<Types/>',
    // Presentation order is 2, 3 (hidden), 1: the file numbers are not the order shown.
    'ppt/presentation.xml': '<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId3"/><p:sldId id="258" r:id="rId1"/></p:sldIdLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels': rels([['rId1', 'slide', 'slides/slide1.xml'], ['rId2', 'slide', 'slides/slide2.xml'], ['rId3', 'slide', '/ppt/slides/slide3.xml']]),
    'ppt/slides/slide2.xml': slide(`${shape('body', 'Insurers price flood risk on old maps', 'HK$4.1B lost &amp; uninsured in 2023', '保险公司缺乏街道级别的洪水数据')}${shape('title', 'Problem')}`
      + '<p:graphicFrame><a:graphic><a:graphicData><a:tbl><a:tr><a:tc><a:txBody><a:p><a:r><a:t>Customer</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:p><a:r><a:t>Stage</a:t></a:r></a:p></a:txBody></a:tc></a:tr>'
      + '<a:tr><a:tc><a:txBody><a:p><a:r><a:t>Link REIT</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:p><a:r><a:t>Paid </a:t></a:r><a:r><a:t>pilot</a:t></a:r></a:p></a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>'
      + '<p:pic><p:blipFill><a:blip r:embed="rId5"/></p:blipFill></p:pic><p:pic><p:blipFill><a:blip r:embed="rId6"/></p:blipFill></p:pic><p:pic><p:blipFill><a:blip r:embed="rId5"/></p:blipFill></p:pic>'),
    'ppt/slides/_rels/slide2.xml.rels': rels([['rId5', 'image', '../media/image1.png'], ['rId6', 'image', '../media/drawing.emf'], ['rId7', 'notesSlide', '../notesSlides/notesSlide2.xml'], ['rId8', 'chart', '../charts/chart1.xml']]),
    'ppt/notesSlides/notesSlide2.xml': `<p:notes xmlns:a="a" xmlns:p="p"><p:cSld><p:spTree>${shape('sldNum', '2')}${shape('body', 'Open with the flood story.')}</p:spTree></p:cSld></p:notes>`,
    'ppt/charts/chart1.xml': '<c:chartSpace xmlns:c="c" xmlns:a="a"><c:chart><c:title><c:tx><c:rich><a:p><a:r><a:t>Revenue</a:t></a:r></a:p></c:rich></c:tx></c:title><c:plotArea><c:barChart>'
      + '<c:ser><c:tx><c:strRef><c:strCache><c:pt idx="0"><c:v>HK$M</c:v></c:pt></c:strCache></c:strRef></c:tx><c:cat><c:strRef><c:strCache><c:pt idx="0"><c:v>2025</c:v></c:pt><c:pt idx="1"><c:v>2026</c:v></c:pt></c:strCache></c:strRef></c:cat>'
      + '<c:val><c:numRef><c:numCache><c:pt idx="0"><c:v>0.4</c:v></c:pt><c:pt idx="1"><c:v>1.9</c:v></c:pt></c:numCache></c:numRef></c:val></c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>',
    'ppt/slides/slide3.xml': slide(shape('title', 'Appendix: old pricing'), ' show="0"'),
    'ppt/slides/slide1.xml': slide(shape('title', 'The ask') + shape(null, 'HK$12M for 18 months: 3 engineers, 2 city launches')),
    'ppt/media/image1.png': PNG,
    'ppt/media/drawing.emf': Uint8Array.from([1, 2, 3]),
    ...extra,
  })
}

test('a PowerPoint deck is read in the order it is presented: title first, text, table rows, chart numbers, notes; hidden slides are skipped', () => {
  const read = pptx.readPptx(deck())
  assert.deepEqual([read.slideCount, read.hiddenSlides, read.slides.map(item => item.number)], [3, 1, [1, 2]])
  const [problem, ask] = read.slides
  assert.equal(problem.title, 'Problem')
  assert.deepEqual(problem.lines, ['Problem', 'Insurers price flood risk on old maps', 'HK$4.1B lost & uninsured in 2023', '保险公司缺乏街道级别的洪水数据', 'Customer | Stage', 'Link REIT | Paid pilot'])
  assert.deepEqual(problem.charts, ['Chart: Revenue\nHK$M — 2025: 0.4, 2026: 1.9'])
  // The notes page repeats the slide number in its own box; only the notes are kept.
  assert.equal(problem.notes, 'Open with the flood story.')
  assert.deepEqual(ask.lines, ['The ask', 'HK$12M for 18 months: 3 engineers, 2 city launches'])
})

test('pictures are taken once each, from the slide they sit on, and only kinds a reader can see', () => {
  const [problem, ask] = pptx.readPptx(deck()).slides
  assert.deepEqual(problem.pictures.map(item => [item.name, item.mimeType, [...item.data]]), [['image1.png', 'image/png', [...PNG]]])
  assert.deepEqual(ask.pictures, [])
})

test('the text carries the same slide markers a PDF has, so a report can quote a slide by number', () => {
  const text = pptx.pptxPageText(pptx.readPptx(deck()))
  assert.match(text, /Link REIT \| Paid pilot\nChart: Revenue\nHK\$M — 2025: 0\.4, 2026: 1\.9\nSpeaker notes: Open with the flood story\.\n-- 1 of 2 --\n\nThe ask/)
  assert.ok(text.endsWith('-- 2 of 2 --'))
  const slides = deckSlides(text)
  assert.deepEqual(findQuote('HK$12M for 18 months', slides), { quote: 'HK$12M for 18 months', slide: 2 })
  assert.equal(findQuote('Link REIT | Paid pilot', slides).slide, 1)
  assert.match(pptx.pptxText(pptx.readPptx(deck())), /^Slide 1: Problem\nInsurers price/)
})

test('files that are not a readable PowerPoint deck are refused with what to do', () => {
  const legacy = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0])
  assert.throws(() => pptx.readPptx(legacy), /old PowerPoint file \(\.ppt\)\. Save it as \.pptx or PDF/)
  assert.throws(() => pptx.readPptx(new TextEncoder().encode('not a zip at all')), /not a PowerPoint deck/)
  assert.throws(() => pptx.readPptx(zip({ 'word/document.xml': '<w/>' })), /Word document, not a PowerPoint deck/)
  assert.throws(() => pptx.readPptx(zip({ 'ppt/presentation.xml': '<p:presentation/>' })), /has no slides/)
  const allHidden = zip({ 'ppt/presentation.xml': '<p:presentation/>', 'ppt/slides/slide1.xml': slide(shape('title', 'Hidden'), ' show="0"') })
  assert.throws(() => pptx.readPptx(allHidden), /Every slide in this PowerPoint deck is hidden/)
  assert.ok([pptx.isZip(deck()), pptx.isLegacyPpt(legacy), pptx.isPdf(new TextEncoder().encode('%PDF-1.7'))].every(Boolean))
  assert.ok(![pptx.isZip(legacy), pptx.isPdf(deck()), pptx.isLegacyPpt(deck())].some(Boolean))
})

test('scoring reads a PowerPoint deck by its bytes, whatever the address says, and refuses one with nothing to read', async () => {
  const filler = Array.from({ length: 12 }, (_, index) => `Customer ${index + 1} signed a paid pilot worth HK$${(index + 1) * 40}k in 2026`)
  const full = deck({ 'ppt/slides/slide1.xml': slide(shape('title', 'The ask') + shape(null, ...filler)) })
  // Stored as a document ('application/pdf'), as a Drive import or a renamed file would be.
  const material = await questionPanelMaterial({ mimeType: 'application/pdf', bytes: new Uint8Array(full), submitterNotes: null })
  assert.equal(material.pageCount, 2)
  assert.match(material.text, /Customer 12 signed a paid pilot worth HK\$480k in 2026\n-- 2 of 2 --$/)
  assert.match(material.notes[0], /Read from a PowerPoint file: each slide’s text, notes, chart numbers and pictures\. Slide layout and drawings were not seen\./)
  assert.equal(material.notes[1], '1 hidden slide was left out.')
  await assert.rejects(questionPanelMaterial({ mimeType: pptx.PPTX_MIME_TYPE, bytes: new Uint8Array(zip({ 'ppt/presentation.xml': '<p/>', 'ppt/slides/slide1.xml': slide(shape('title', 'Hi')) })) }), /too little readable text and no pictures.*Export it as PDF/)
  await assert.rejects(questionPanelMaterial({ mimeType: 'application/pdf', bytes: Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]) }), /old PowerPoint file \(\.ppt\)/)
})

test('a PowerPoint deck is a document like a PDF everywhere a file is chosen; its name says which it is', () => {
  const file = (name, type = '', size = 10) => ({ name, type, size })
  assert.equal(materials.resolveFileContentType(file('Seed deck.pptx', materials.PPTX_FILE_MIME)), 'pdf')
  assert.equal(materials.resolveFileContentType(file('SEED.PPTX')), 'pdf')
  // An old .ppt is a document too; it is usable once the site has converted it to PDF.
  assert.equal(materials.resolveFileContentType(file('old.ppt', 'application/vnd.ms-powerpoint')), 'pdf')
  assert.ok(materials.isPptxFile(file('a.pptx')) && !materials.isPptxFile(file('a.pdf', 'application/pdf')) && !materials.isPptxFile(file('a.ppt')))
  assert.ok(materials.isLegacyPptFile(file('a.PPT')) && materials.isPresentationFile(file('a.ppt')) && materials.isPresentationFile(file('a.pptx')) && !materials.isPresentationFile(file('a.pdf')))
  assert.ok(materials.isPptxUrl('https://x.supabase.co/storage/v1/object/public/pitch-decks/pdfs/1-deck.PPTX?download=1'))
  assert.ok(!materials.isPptxUrl('https://x/pitch-decks/pdfs/1-deck.pptx.pdf') && !materials.isPptxUrl(null))
  assert.deepEqual([materials.materialTitle('pdf', 'https://x/a.pptx'), materials.materialTitle('pdf', 'https://x/a.pdf'), materials.materialDownloadName('Round 2', 'pdf', 'https://x/a.pptx')], ['PowerPoint', 'PDF', 'Round_2.pptx'])
  for (const accept of [materials.SUBMISSION_UPLOAD_ACCEPT, materials.VERSION_UPLOAD_ACCEPT, materials.DECK_FILE_ACCEPT]) assert.match(accept, /\.pptx/)
  // Admin batch upload and review groups run PDF-only steps.
  assert.doesNotMatch(materials.DOCUMENT_UPLOAD_ACCEPT, /pptx/)
})

test('every refused file gets a reason, and the one ceiling is 500 MB', () => {
  const file = (name, type = '', size = 10) => ({ name, type, size })
  assert.equal(materials.uploadRefusal(file('deck.pptx')), null)
  assert.equal(materials.uploadRefusal(file('deck.pdf', 'application/pdf', 180 * 1024 * 1024)), null)
  assert.equal(materials.uploadRefusal(file('deck.pdf', 'application/pdf', 500 * 1024 * 1024 + 1)), 'deck.pdf is larger than 500 MB.')
  assert.equal(materials.uploadRefusal(file('deck.ppt')), null)
  assert.match(materials.uploadRefusal(file('deck.pps')), /PowerPoint show or template/)
  assert.match(materials.uploadRefusal(file('deck.odp')), /cannot be read\. Save it as \.pptx or PDF/)
  assert.equal(materials.uploadRefusal(file('deck.pdf', 'application/pdf', 0)), 'deck.pdf is empty.')
  assert.equal(materials.uploadRefusal(file('clip.mp4', 'video/mp4'), ['pdf', 'image']), 'clip.mp4 is not a file Trieval can read. Add a PDF, PowerPoint (.pptx) or image file.')
  assert.equal(materials.MAX_UPLOAD_BYTES, 500 * 1024 * 1024)
})

// ─── Pictures ─────────────────────────────────────────────────────────────────

const { checkedPictureSize } = loadWebSource('lib/media/picture-check.ts')

// A PNG's outer structure with any size: enough for the size check, which never decodes.
function png(width, height, dataBytes = 200) {
  const chunk = (type, data) => { const bytes = new Uint8Array(12 + data.length), view = new DataView(bytes.buffer); view.setUint32(0, data.length); bytes.set(new TextEncoder().encode(type), 4); bytes.set(data, 8); return bytes }
  const header = new Uint8Array(13), view = new DataView(header.buffer)
  view.setUint32(0, width); view.setUint32(4, height); header[8] = 8; header[9] = 2
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', new Uint8Array(dataBytes).fill(7)), chunk('IEND', new Uint8Array(0))]))
}
function jpeg(width, height, scanBytes = 200) {
  const frame = [0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0]
  return Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, ...frame, 0xff, 0xda, 0, 4, 1, 2, ...new Array(scanBytes).fill(9), 0xff, 0xd9])
}

test('a picture is measured in plain code; broken or absurd ones give no size', () => {
  assert.deepEqual(checkedPictureSize(png(1280, 720), 'image/png'), { width: 1280, height: 720 })
  assert.deepEqual(checkedPictureSize(jpeg(1024, 576), 'image/jpeg'), { width: 1024, height: 576 })
  // The cases that ended the process when handed to the image library on 22 December 2026.
  assert.equal(checkedPictureSize(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]), 'image/png'), null)
  assert.equal(checkedPictureSize(png(400, 300, 0), 'image/png'), null)
  assert.equal(checkedPictureSize(png(60000, 60000), 'image/png'), null)
  assert.equal(checkedPictureSize(jpeg(400, 300, 0), 'image/jpeg'), null)
  assert.equal(checkedPictureSize(jpeg(400, 300).subarray(0, 12), 'image/jpeg'), null)
  assert.equal(checkedPictureSize(png(400, 300), 'image/jpeg'), null)
  assert.equal(checkedPictureSize(png(400, 300), 'image/gif'), null)
})

// Real pictures, made here: the reader path decodes them (with sharp), so structure alone is not enough.
const sharp = (await import('sharp')).default
const realPicture = (width, height, format = 'png') => sharp({ create: { width, height, channels: 3, background: { r: 20, g: 90, b: 60 } } })[format]().toBuffer().then(buffer => new Uint8Array(buffer))
const sizeOf = async data => { const { width, height, format } = await sharp(data).metadata(); return [width, height, format] }
const { readerPicture, readerTargetSize } = loadWebSource('lib/media/reader-picture.ts')

test('a picture is scaled to what the deck reader accepts: each side 300 to 1568 pixels', () => {
  const target = (width, height) => { const size = readerTargetSize(width, height); return [size.width, size.height, size.padded] }
  assert.deepEqual(target(1280, 720), [1280, 720, false])
  assert.deepEqual(target(1600, 900), [1568, 882, false])
  assert.deepEqual(target(4000, 2250), [1568, 882, false])
  assert.deepEqual(target(1024, 4000), [401, 1568, false])
  // Too small is scaled up; a long strip is set on white to reach the minimum.
  assert.deepEqual(target(200, 200), [300, 300, false])
  assert.deepEqual(target(1024, 200), [1536, 300, false])
  assert.deepEqual(target(8192, 100), [1568, 300, true])
})

test('an uploaded image of any size can be scored: large ones are scaled for the reading, the file itself is not changed', async () => {
  const fits = await realPicture(1280, 720)
  const same = await questionPanelMaterial({ mimeType: 'image/png', bytes: fits })
  assert.deepEqual([same.slides.length, same.slides[0].format, [...same.slides[0].data].length, same.notes], [1, 'png', fits.length, []])
  assert.deepEqual(same.slides[0].data, fits)
  // The fault found on 22 December 2026: an image over 1568 pixels was refused by the reader and the job failed.
  const large = await questionPanelMaterial({ mimeType: 'image/jpeg', bytes: await realPicture(3000, 2000, 'jpeg') })
  assert.deepEqual(await sizeOf(large.slides[0].data), [1568, 1045, 'jpeg'])
  assert.deepEqual(large.notes, ['The image was scaled to 1568 by 1045 pixels for reading; the uploaded file is unchanged.'])
  assert.deepEqual(await sizeOf((await questionPanelMaterial({ mimeType: 'image/png', bytes: await realPicture(200, 200) })).slides[0].data), [300, 300, 'jpeg'])
  assert.deepEqual(await sizeOf((await questionPanelMaterial({ mimeType: 'image/webp', bytes: await realPicture(900, 600, 'webp') })).slides[0].data), [900, 600, 'jpeg'])
  await assert.rejects(questionPanelMaterial({ mimeType: 'image/png', bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]) }), /This image could not be read, so it cannot be scored/)
  // A picture that only looks whole is not passed on: the reader would refuse the whole request.
  assert.equal(await readerPicture(png(1280, 720), 'image/png'), null)
})

test('pictures in a PowerPoint deck reach the reader at a size it accepts; icons and broken ones are left out', async () => {
  const filler = Array.from({ length: 8 }, (_, index) => `Customer ${index + 1} signed a paid pilot worth HK$${(index + 1) * 40}k in 2026`)
  const names = ['fits.png', 'photo.jpeg', 'large.png', 'icon.png', 'broken.png']
  const fits = await realPicture(1280, 720)
  const withPictures = deck({
    'ppt/slides/slide1.xml': slide(shape('title', 'The ask') + shape(null, ...filler) + names.map((_, index) => `<p:pic><p:blipFill><a:blip r:embed="rId${index + 1}"/></p:blipFill></p:pic>`).join('')),
    'ppt/slides/_rels/slide1.xml.rels': rels(names.map((name, index) => [`rId${index + 1}`, 'image', `../media/${name}`])),
    'ppt/media/fits.png': fits, 'ppt/media/photo.jpeg': await realPicture(4000, 2250, 'jpeg'), 'ppt/media/large.png': await realPicture(1600, 900),
    'ppt/media/icon.png': await realPicture(120, 120), 'ppt/media/broken.png': Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]),
  })
  const material = await questionPanelMaterial({ mimeType: pptx.PPTX_MIME_TYPE, bytes: new Uint8Array(withPictures) })
  // Slide 2 as presented holds the pictures. The one that fits is the file's own bytes; the others are scaled.
  assert.deepEqual(material.slides.map(item => [item.slide, item.format]), [[2, 'png'], [2, 'jpg'], [2, 'jpg']])
  assert.deepEqual(material.slides[0].data, fits)
  assert.deepEqual([await sizeOf(material.slides[1].data), await sizeOf(material.slides[2].data)], [[1568, 882, 'jpeg'], [1568, 882, 'jpeg']])
  assert.equal(material.notes.length, 2)
})

test('a logo or background repeated across the deck is not sent as content', async () => {
  const logo = await realPicture(600, 400), chart = await realPicture(800, 500), body = Array.from({ length: 4 }, (_, index) => `Point ${index + 1}: revenue grew to HK$${index + 2}M with 40 paying customers in 2026`)
  const files = { '[Content_Types].xml': '<Types/>', 'ppt/presentation.xml': '<p:presentation/>', 'ppt/media/logo.png': logo, 'ppt/media/chart.png': chart }
  for (let index = 1; index <= 8; index += 1) {
    files[`ppt/slides/slide${index}.xml`] = slide(shape('title', `Slide ${index}`) + shape(null, ...body) + '<p:pic><p:blipFill><a:blip r:embed="rId1"/></p:blipFill></p:pic>' + (index === 3 ? '<p:pic><p:blipFill><a:blip r:embed="rId2"/></p:blipFill></p:pic>' : ''))
    files[`ppt/slides/_rels/slide${index}.xml.rels`] = rels([['rId1', 'image', '../media/logo.png'], ['rId2', 'image', '../media/chart.png']])
  }
  const material = await questionPanelMaterial({ mimeType: pptx.PPTX_MIME_TYPE, bytes: new Uint8Array(zip(files)) })
  assert.deepEqual(material.slides.map(item => [item.slide, item.data.length]), [[3, chart.length]])
  assert.equal(material.pageCount, 8)
})

test('a file past the storage setting is explained as a setting, not as the person\'s mistake', () => {
  assert.match(materials.storageRefusalMessage({ message: 'The object exceeded the maximum allowed size', statusCode: '413' }, 'Deck.pdf'), /^Deck\.pdf is larger than the storage limit set for this site\. The limit is raised in Supabase, under Storage settings/)
  assert.match(materials.storageRefusalMessage({ message: 'Payload too large' }), /^This file is larger than the storage limit/)
  assert.equal(materials.storageRefusalMessage({ message: 'new row violates row-level security policy' }), null)
  assert.equal(materials.storageRefusalMessage(null), null)
})
