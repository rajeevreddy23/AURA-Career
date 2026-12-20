export async function extractTextFromPdf(file: File): Promise<string> {
  if (typeof window === 'undefined') {
    throw new Error('PDF parsing is only supported in browser environments.');
  }

  try {
    // The legacy build carries polyfills; the modern build uses Map.getOrInsertComputed,
    // which many phones and older browsers don't have yet, so PDF upload failed there.
    const pdfjsLib: any = await import('pdfjs-dist/legacy/build/pdf.mjs');

    // Serve the matching worker from this site instead of a CDN, so the versions always match
    // and a blocked CDN (campus network, ad blocker) can't break uploads.
    // "npm run build" copies it into /public (see the prebuild script in package.json).
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
    }

    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    let fullText = '';

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const tokenizedText = await page.getTextContent();
      const pageText = tokenizedText.items
        .map((item: any) => item.str)
        .join(' ');
      fullText += pageText + '\n\n';
    }

    return fullText.trim();
  } catch (error) {
    console.error('PDF text extraction error:', error);
    throw new Error('Failed to parse PDF text. Please ensure the file is a valid readable PDF.');
  }
}

