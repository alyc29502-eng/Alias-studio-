declare module 'mammoth' {
  export function extractRawText(input: {
    buffer?: Buffer;
    arrayBuffer?: ArrayBuffer;
    path?: string;
  }): Promise<{ value: string; messages: Array<{ type: string; message: string }> }>;
}
