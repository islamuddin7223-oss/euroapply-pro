import { workerData, parentPort } from 'node:worker_threads';
import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
const b = Buffer.from(workerData.bytes);
if (workerData.kind === 'docx') parentPort!.postMessage((await mammoth.extractRawText({ buffer: b })).value);
else {
  const pdf = await getDocumentProxy(new Uint8Array(b));
  if (pdf.numPages > 20) throw new Error('too many pages');
  parentPort!.postMessage((await extractText(pdf, { mergePages: true })).text);
}
