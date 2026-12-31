declare module "pdfjs-dist/build/pdf.worker.min.mjs?url" {
  const workerUrl: string;
  export default workerUrl;
}

declare module "mammoth/mammoth.browser.min.js" {
  export interface MammothConvertResult {
    value: string;
    messages: Array<{ type: string; message: string }>;
  }

  export interface MammothBrowserApi {
    convertToHtml(input: {
      arrayBuffer: ArrayBuffer;
    }): Promise<MammothConvertResult>;
    extractRawText(input: {
      arrayBuffer: ArrayBuffer;
    }): Promise<MammothConvertResult>;
  }

  const mammoth: MammothBrowserApi;
  export default mammoth;
}
