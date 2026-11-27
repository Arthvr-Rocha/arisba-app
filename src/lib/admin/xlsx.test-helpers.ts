import { crc32 } from "./xlsx";

/**
 * Leitor de zip "stored" só para os testes: percorre o diretório central,
 * confere assinatura, método 0, tamanhos e CRC de cada arquivo e devolve o texto.
 */
export function readStoredZip(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const eocd = bytes.byteLength - 22;
  if (view.getUint32(eocd, true) !== 0x06054b50) throw new Error("fim do diretório central ausente");
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const files = new Map<string, string>();

  for (let i = 0; i < count; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) throw new Error(`entrada central ${i} inválida`);
    const method = view.getUint16(offset + 10, true);
    const crc = view.getUint32(offset + 16, true);
    const size = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    if (method !== 0) throw new Error(`${name}: método ${method}, esperado 0 (stored)`);

    if (view.getUint32(localOffset, true) !== 0x04034b50) throw new Error(`${name}: cabeçalho local inválido`);
    const localNameLength = view.getUint16(localOffset + 26, true);
    const extraLength = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localNameLength + extraLength;
    const data = bytes.subarray(start, start + size);
    if (crc32(data) !== crc) throw new Error(`${name}: CRC não confere`);

    files.set(name, decoder.decode(data));
    offset += 46 + nameLength;
  }
  return files;
}
