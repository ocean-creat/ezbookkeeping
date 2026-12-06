import { createWorker, PSM } from 'tesseract.js';
import workerPath from 'tesseract.js/dist/worker.min.js?url';
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';

export async function createFamilyBillOCR() {
    const worker = await createWorker('chi_sim+eng', 1, {
        workerPath,
        corePath,
        langPath: new URL('./js/ocr/', window.location.href).href,
        workerBlobURL: false
    });
    try {
        await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
        return worker;
    } catch (error) {
        await worker.terminate();
        throw error;
    }
}
