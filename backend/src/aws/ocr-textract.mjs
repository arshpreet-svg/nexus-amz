import { TextractClient, DetectDocumentTextCommand } from '@aws-sdk/client-textract';

export function createTextractOcr(client = new TextractClient({})) {
  return async function ocr(base64Image) {
    const data = String(base64Image).replace(/^data:[^,]+,/, '');
    const bytes = Buffer.from(data, 'base64');
    if (bytes.length < 100) throw Object.assign(new Error('Empty image'), { status: 400 });
    const r = await client.send(new DetectDocumentTextCommand({ Document: { Bytes: bytes } }));
    return (r.Blocks || []).filter(b => b.BlockType === 'LINE' && b.Text).map(b => b.Text);
  };
}
