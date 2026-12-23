import type { AttachmentMetadata } from '../../email/models/email'
import { RULES } from '../rules'
import type { RuleId } from '../rules'
import type { AttachmentAnalysis, Indicator, Severity } from '../types'

/** Extensions that run code when opened on common desktop platforms. */
export const EXECUTABLE_EXTENSIONS = [
  'exe', 'com', 'scr', 'pif', 'cpl', 'msi', 'msp', 'msc', 'dll', 'bat', 'cmd', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'wsh', 'wsc',
  'ps1', 'psm1', 'hta', 'jar', 'reg', 'lnk', 'url', 'scf', 'inf', 'sct', 'appx', 'msix', 'appref-ms', 'application',
  'app', 'command', 'sh', 'apk', 'xll', 'chm', 'library-ms', 'settingcontent-ms',
]
/** Disk images bypass some "Mark of the Web" protections and hide their contents from filters. */
export const DISK_IMAGE_EXTENSIONS = ['iso', 'img', 'vhd', 'vhdx', 'dmg']
export const MACRO_EXTENSIONS = ['docm', 'dotm', 'xlsm', 'xltm', 'xlam', 'xlsb', 'pptm', 'potm', 'ppam', 'ppsm', 'sldm']
/** Legacy Office binary formats can also contain macros. */
export const LEGACY_OFFICE_EXTENSIONS = ['doc', 'dot', 'xls', 'xlt', 'ppt', 'pps']
export const ARCHIVE_EXTENSIONS = ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'cab', 'arj', 'lzh', 'ace', 'zipx']
export const HTML_EXTENSIONS = ['html', 'htm', 'shtml', 'xhtml', 'mht', 'mhtml', 'svg', 'svgz']
const DECOY_EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'jpg', 'jpeg', 'png', 'gif', 'csv', 'odt']

/** Expected MIME types per extension (lower-case). Generic types are tolerated separately. */
const EXPECTED_MIME: Record<string, string[]> = {
  pdf: ['application/pdf'],
  doc: ['application/msword'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  xls: ['application/vnd.ms-excel'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ppt: ['application/vnd.ms-powerpoint'],
  pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  jpg: ['image/jpeg', 'image/pjpeg'],
  jpeg: ['image/jpeg', 'image/pjpeg'],
  png: ['image/png'],
  gif: ['image/gif'],
  txt: ['text/plain'],
  csv: ['text/csv', 'text/plain', 'application/vnd.ms-excel'],
  html: ['text/html'],
  htm: ['text/html'],
  svg: ['image/svg+xml'],
  zip: ['application/zip', 'application/x-zip-compressed', 'application/x-zip'],
  ics: ['text/calendar'],
  eml: ['message/rfc822'],
}
const GENERIC_MIME = ['application/octet-stream', 'application/x-download', 'application/force-download', 'binary/octet-stream', 'application/unknown', '']

function indicator(ruleId: RuleId, explanation: string, severity: Severity = RULES[ruleId].defaultSeverity): Indicator {
  return { ruleId, label: RULES[ruleId].title, severity, explanation }
}

/** Removes characters used to disguise filenames (bidi overrides, zero-width characters). */
function visibleFilename(filename: string): { cleaned: string; hidden: string[] } {
  const hidden: string[] = []
  const cleaned = filename.replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, character => {
    hidden.push(`U+${character.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`)
    return ''
  })
  return { cleaned: cleaned.trim().replace(/[.\s]+$/, ''), hidden }
}

/**
 * Analyses attachment metadata only; content is never opened. Rules:
 * - attachments.double-extension: a decoy document/image extension followed by an executable, disk-image or
 *   HTML extension (e.g. invoice.pdf.exe), bidi/zero-width characters hiding the real extension (high),
 *   or a long run of spaces before the extension (medium).
 * - attachments.executable: executable/script/shortcut extension (incl. LNK), or an ISO/IMG/VHD disk image.
 * - attachments.macro-enabled: macro-enabled Office extension (medium); legacy binary Office formats (low).
 * - attachments.mime-mismatch: declared MIME type contradicts the extension (generic octet-stream is tolerated),
 *   or a dangerous extension declared as a harmless document/image type.
 * - attachments.archive: archive whose contents are not inspected (low).
 * - attachments.html: HTML/SVG/MHT attachment, which can host local phishing forms or scripts.
 */
export function analyseAttachment(attachment: AttachmentMetadata): AttachmentAnalysis {
  const indicators: Indicator[] = []
  const { cleaned, hidden } = visibleFilename(attachment.filename || '')
  const lower = cleaned.toLowerCase()
  const parts = lower.split('.')
  const extension = parts.length > 1 ? parts[parts.length - 1] : undefined
  const previous = parts.length > 2 ? parts[parts.length - 2] : undefined
  const mime = (attachment.mimeType || '').toLowerCase().split(';')[0].trim()
  const dangerous = !!extension && (EXECUTABLE_EXTENSIONS.includes(extension) || DISK_IMAGE_EXTENSIONS.includes(extension) || HTML_EXTENSIONS.includes(extension))

  if (hidden.length) {
    indicators.push(indicator('attachments.double-extension', `The filename contains invisible or text-direction control characters (${hidden.join(', ')}). These can make a file display with a misleading extension.`))
  } else if (previous && extension && dangerous && DECOY_EXTENSIONS.includes(previous)) {
    indicators.push(indicator('attachments.double-extension', `"${attachment.filename}" appears to be a .${previous} file but its real extension is .${extension}. Systems that hide known extensions would display it as "${parts.slice(0, -1).join('.')}".`))
  } else if (/\s{5,}\S*\.[a-z0-9]{2,5}$/i.test(attachment.filename)) {
    indicators.push(indicator('attachments.double-extension', 'The filename contains a long run of spaces before the extension, which pushes the real extension out of view.', 'medium'))
  }

  if (extension && EXECUTABLE_EXTENSIONS.includes(extension)) {
    indicators.push(indicator('attachments.executable', `.${extension} files can run code or commands when opened. Legitimate business email rarely needs to deliver them.`))
  } else if (extension && DISK_IMAGE_EXTENSIONS.includes(extension)) {
    indicators.push(indicator('attachments.executable', `.${extension} disk images open as a drive and are frequently used to deliver executables or shortcuts past email filters and download protections.`))
  }
  if (extension && MACRO_EXTENSIONS.includes(extension)) {
    indicators.push(indicator('attachments.macro-enabled', `.${extension} is a macro-enabled Office format. Macros can run code if the recipient enables content.`))
  } else if (extension && LEGACY_OFFICE_EXTENSIONS.includes(extension)) {
    indicators.push(indicator('attachments.macro-enabled', `.${extension} is a legacy Office format that can contain macros; whether it does is not inspected.`, 'low'))
  }
  if (extension && ARCHIVE_EXTENSIONS.includes(extension)) {
    indicators.push(indicator('attachments.archive', `.${extension} archives can contain any file type, and password-protected archives prevent scanning. MailTrace does not open archives.`))
  }
  if (extension && HTML_EXTENSIONS.includes(extension)) {
    indicators.push(indicator('attachments.html', `.${extension} attachments open in a browser and can display a local login form or run scripts without any visible web address.`))
  } else if (!extension && /^(?:text\/html|image\/svg\+xml)$/.test(mime)) {
    indicators.push(indicator('attachments.html', `The attachment is declared as ${mime} and would open in a browser.`))
  }

  const expected = extension ? EXPECTED_MIME[extension] : undefined
  if (extension && expected && !GENERIC_MIME.includes(mime) && !expected.includes(mime)) {
    indicators.push(indicator('attachments.mime-mismatch', `The filename ends in .${extension} but the declared type is ${mime} (expected ${expected.join(' or ')}). Mismatches can be harmless mislabelling or an attempt to evade filters.`))
  } else if (extension && dangerous && !HTML_EXTENSIONS.includes(extension) && /^(?:application\/pdf|image\/|text\/plain)/.test(mime)) {
    indicators.push(indicator('attachments.mime-mismatch', `The filename ends in .${extension} but the declared type is ${mime}, which suggests a harmless document.`))
  }

  return { attachment, extension, indicators }
}

export function analyseAttachments(attachments: AttachmentMetadata[]): AttachmentAnalysis[] {
  return attachments.map(analyseAttachment)
}
