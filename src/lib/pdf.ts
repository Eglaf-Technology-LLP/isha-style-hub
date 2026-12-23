import { Platform } from 'react-native';
import type * as BlobUtil from 'react-native-blob-util';
import type * as HtmlToPdf from 'react-native-html-to-pdf';

// Make a PDF of an HTML page (src/lib/taxDocsHtml.ts) and hand it to the
// phone, the app's "Print / Save as PDF" (the website prints in the
// browser):
// - iOS: the full-screen preview, whose share button has Print and Save to
//   Files.
// - Android 10 and later: kept in Downloads/AllBoutiqs, then opened in the
//   phone's PDF viewer (print and share are there). On older Android, where
//   Downloads needs the storage permission the app doesn't ask for, it opens
//   in the viewer straight away.
// Resolves what happened, for the button to say. The two native libraries
// load on the first press: a build without them (an iOS build before `pod
// install`) then fails this button only, not every screen that has one.

export type PdfOutcome =
  | { kind: 'opened' }
  // Saved, but no app on the phone opens a PDF.
  | { kind: 'saved'; where: string };

const A4 = { width: 595, height: 842 }; // points

// "Invoice ABF/2627/00006" -> "Invoice-ABF-2627-00006"
export const pdfFileName = (title: string) =>
  title
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'AllBoutiqs';

export async function sharePdf(
  html: string,
  title: string,
): Promise<PdfOutcome> {
  const { generatePDF }: typeof HtmlToPdf = require('react-native-html-to-pdf');
  const { media, open }: typeof BlobUtil = require('react-native-blob-util');
  const name = pdfFileName(title);
  const { filePath } = await generatePDF({
    html,
    fileName: name,
    ...A4,
    // iOS page margins (Android takes them from the page's @page rule).
    padding: 34,
    bgColor: '#FFFFFF',
    shouldPrintBackgrounds: true,
  });
  const path = filePath.replace(/^file:\/\//, '');
  const mime = 'application/pdf';

  if (Platform.OS === 'ios') {
    await open.file(path);
    return { kind: 'opened' };
  }

  let target = path;
  let saved = false;
  if (Number(Platform.Version) >= 29) {
    target = await media.copyToMediaStore(
      { name: `${name}.pdf`, parentFolder: 'AllBoutiqs', mime },
      'Download',
      path,
    );
    saved = true;
  }
  try {
    await open.file(target, { mime });
    return { kind: 'opened' };
  } catch (e) {
    if (saved) return { kind: 'saved', where: 'Downloads/AllBoutiqs' };
    throw e;
  }
}
