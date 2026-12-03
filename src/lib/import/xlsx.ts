const maximum = 5 * 1024 * 1024;
const decode = new TextDecoder("utf-8", { fatal: true });

type Entry = { offset: number; compressed: number; size: number; method: number };

async function textEntry(bytes: ArrayBuffer, entry: Entry) {
  const data = new DataView(bytes);
  const offset = entry.offset;
  if (data.getUint32(offset, true) !== 0x04034b50) throw new Error("Tệp Excel bị hỏng.");
  const start = offset + 30 + data.getUint16(offset + 26, true) + data.getUint16(offset + 28, true);
  if (entry.size > maximum || start + entry.compressed > bytes.byteLength) throw new Error("Trang tính vượt giới hạn đọc.");
  const buffer = bytes.slice(start, start + entry.compressed);
  if (entry.method === 0 && entry.size === entry.compressed) return decode.decode(buffer);
  if (entry.method !== 8) throw new Error("Kiểu nén Excel chưa được hỗ trợ.");
  const reader = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  let total = 0;
  let xml = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      total += chunk.value.byteLength;
      if (total > entry.size) throw new Error("Trang tính vượt giới hạn đọc.");
      xml += decoder.decode(chunk.value, { stream: true });
    }
  } finally {
    await reader.cancel();
  }
  if (total !== entry.size) throw new Error("Trang tính không đầy đủ.");
  return xml + decoder.decode();
}

function getEntries(bytes: ArrayBuffer) {
  const view = new DataView(bytes);
  let end = bytes.byteLength - 22;
  const minimum = Math.max(0, end - 65535);
  while (end >= minimum &&
    (view.getUint32(end, true) !== 0x06054b50 || end + 22 + view.getUint16(end + 20, true) !== bytes.byteLength)) end--;
  if (end < minimum || view.getUint16(end + 4, true) || view.getUint16(end + 6, true)) throw new Error("Chọn tệp .xlsx hợp lệ.");
  const count = view.getUint16(end + 10, true);
  let cursor = view.getUint32(end + 16, true);
  const entries = new Map<string, Entry>();
  if (count > 2000) throw new Error("Tệp Excel có quá nhiều thành phần.");
  for (let index = 0; index < count; index++) {
    if (cursor + 46 > end || view.getUint32(cursor, true) !== 0x02014b50) throw new Error("Tệp Excel bị hỏng.");
    const nameLength = view.getUint16(cursor + 28, true);
    const name = decode.decode(bytes.slice(cursor + 46, cursor + 46 + nameLength));
    if (entries.has(name) || view.getUint16(cursor + 8, true) & 1) throw new Error("Tệp Excel không hỗ trợ hoặc có mật khẩu.");
    entries.set(name, {
      method: view.getUint16(cursor + 10, true), compressed: view.getUint32(cursor + 20, true),
      size: view.getUint32(cursor + 24, true), offset: view.getUint32(cursor + 42, true),
    });
    cursor += 46 + nameLength + view.getUint16(cursor + 30, true) + view.getUint16(cursor + 32, true);
  }
  return entries;
}

function elements(node: Document | Element, name: string) {
  return Array.from(node.getElementsByTagNameNS("*", name));
}

export async function readWorkbook(file: File) {
  if (!file.name.toLowerCase().endsWith(".xlsx") || file.size > maximum || file.size < 22) {
    throw new Error("Chọn tệp .xlsx tối đa 5 MB.");
  }
  const bytes = await file.arrayBuffer();
  const entries = getEntries(bytes);
  async function read(name: string) {
    const entry = entries.get(name);
    if (!entry) throw new Error("Không tìm thấy trang tính trong tệp.");
    const xml = await textEntry(bytes, entry);
    if (/<!DOCTYPE/i.test(xml)) throw new Error("Trang tính không hợp lệ.");
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    if (elements(doc, "parsererror").length) throw new Error("Không đọc được trang tính.");
    return doc;
  }
  const workbook = await read("xl/workbook.xml");
  const sheet = elements(workbook, "sheet")[0];
  const id = Array.from(sheet?.attributes ?? []).find((attribute) => attribute.localName === "id")?.value;
  if (!id) throw new Error("Không tìm thấy trang tính đầu tiên.");
  const relations = await read("xl/_rels/workbook.xml.rels");
  const target = elements(relations, "Relationship").find((item) =>
    item.getAttribute("Id") === id && item.getAttribute("Type")?.endsWith("/worksheet") &&
    item.getAttribute("TargetMode") !== "External")?.getAttribute("Target");
  if (!target) throw new Error("Không tìm thấy trang tính đầu tiên.");
  const path = new URL(target, "https://xlsx.invalid/xl/").pathname.slice(1);
  if (!/^xl\/worksheets\/[\w.-]+\.xml$/.test(path)) throw new Error("Đường dẫn trang tính không hợp lệ.");
  const text = (node: Element) => elements(node, "t").map((item) => item.textContent ?? "").join("");
  const shared = entries.has("xl/sharedStrings.xml") ? elements(await read("xl/sharedStrings.xml"), "si").map(text) : [];
  const rows = elements(await read(path), "row");
  const parsed = rows.map((row, index) => {
    const cells = new Map<string, string>();
    for (const cell of elements(row, "c")) {
      const column = /^([A-Z]{1,3})\d+$/.exec(cell.getAttribute("r") ?? "")?.[1];
      if (!column) continue;
      const type = cell.getAttribute("t");
      const value = elements(cell, "v")[0]?.textContent ?? "";
      cells.set(column, type === "s" ? shared[Number(value)] ?? "" : type === "inlineStr" ? text(cell) : value);
    }
    return { row_number: Number(row.getAttribute("r")) || index + 1, cells };
  }).filter((row) => [...row.cells.values()].some((value) => value.trim()));
  if (parsed.length < 2 || parsed.length > 201) throw new Error("Tệp cần một dòng tiêu đề và từ 1 đến 200 học sinh.");
  const aliases: Record<string, string> = {
    full_name: "full_name", "họ tên": "full_name", "họ và tên": "full_name",
    email: "email", phone: "phone", "sđt": "phone", "số điện thoại": "phone",
    student_code: "student_code", "mã học sinh": "student_code",
  };
  const headers = [...parsed[0].cells].flatMap(([column, value]) => {
    const key = aliases[value.trim().normalize("NFC").toLowerCase()];
    return key ? [[column, key] as const] : [];
  });
  if (!headers.some(([, key]) => key === "full_name") || new Set(headers.map(([, key]) => key)).size !== headers.length) {
    throw new Error("Cần một cột Họ tên. Mỗi cột được hỗ trợ chỉ được xuất hiện một lần.");
  }
  return parsed.slice(1).map(({ row_number, cells }) => {
    const data = Object.fromEntries(headers.map(([column, key]) => [key, cells.get(column) ?? ""]));
    return { row_number, full_name: data.full_name ?? "", email: data.email ?? "", phone: data.phone ?? "", student_code: data.student_code ?? "" };
  });
}
