import { CODE } from "@/lib/code";
import {
  DOCUMENT_EXPORTS,
  generateSupabaseValidationReportMarkdown,
  generateWin11ValidationReportMarkdown,
} from "@/lib/docs-generator";
import { buildInstaller, INSTALLER_FILENAME } from "@/lib/installer.server";
import { generateCompleteSql } from "@/lib/sql-generator";
import { VALIDATION_KIT_FILES } from "@/lib/validation-kit";

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function concatBytes(chunks) {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export function createZipArchive(entries) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes =
      entry.content instanceof Uint8Array ? entry.content : encoder.encode(String(entry.content ?? ""));
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // Store (uncompressed, 100% compatible)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralBlock = concatBytes(centralParts);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralBlock.length, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return concatBytes([...localParts, centralBlock, eocd]);
}

export const ZIP_FILENAME = "ChromeProfileManager_v2.0.0.zip";

export function buildProjectZip() {
  const { bat } = buildInstaller();
  const sql = generateCompleteSql();
  const win11Report = generateWin11ValidationReportMarkdown();
  const supaReport = generateSupabaseValidationReportMarkdown();
  const prefix = "ChromeProfileManager_v2.0.0/";

  const entries = [];
  for (const [relPath, content] of Object.entries(CODE)) {
    entries.push({
      name: `${prefix}${relPath}`,
      content,
    });
  }
  entries.push({
    name: `${prefix}CHROME_PROFILE_MANAGER_DATABASE.sql`,
    content: sql,
  });
  entries.push({
    name: `${prefix}${INSTALLER_FILENAME}`,
    content: bat,
  });
  entries.push({
    name: `${prefix}RELATORIO_VALIDACAO_WINDOWS11.md`,
    content: win11Report,
  });
  entries.push({
    name: `${prefix}RELATORIO_VALIDACAO_SUPABASE.md`,
    content: supaReport,
  });
  for (const doc of DOCUMENT_EXPORTS) {
    entries.push({
      name: `${prefix}documentacao/${doc.filename}`,
      content: doc.generate(),
    });
  }
  for (const vk of VALIDATION_KIT_FILES) {
    entries.push({
      name: `${prefix}${vk.zipPath}`,
      content: vk.content,
    });
  }
  entries.push({
    name: `${prefix}validacao_windows11/saida_validacao/RELATORIO_VALIDACAO_WINDOWS11.md`,
    content: win11Report,
  });
  entries.push({
    name: `${prefix}validacao_windows11/saida_validacao/RELATORIO_VALIDACAO_SUPABASE.md`,
    content: supaReport,
  });

  const zipBytes = createZipArchive(entries);
  return {
    zipBytes,
    stats: {
      filename: ZIP_FILENAME,
      entries: entries.length,
      zipBytes: zipBytes.length,
    },
  };
}
