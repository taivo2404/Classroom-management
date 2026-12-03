"use client";

import { useState, useSyncExternalStore } from "react";
import type { ImportRows } from "@/lib/import/students";
import type { commitImport, previewImport } from "@/server/student-import-forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { readWorkbook } from "@/lib/import/xlsx";

type Preview = NonNullable<Awaited<ReturnType<typeof previewImport>>["rows"]>;
type Results = NonNullable<Awaited<ReturnType<typeof commitImport>>["rows"]>;
async function postImport<T>(operation: "preview" | "commit", classId: string, rows: ImportRows): Promise<T> {
  const response = await fetch("/forms/teacher-import/" + operation, {
    method: "POST",
    body: new URLSearchParams({ class: classId, rows: JSON.stringify(rows) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? result.message ?? "Không gửi được dữ liệu nhập.");
  return result;
}

const errors: Record<string, string> = {
  DUPLICATE: "Trùng email hoặc mã học sinh.", CLASS_FULL: "Lớp đã đủ sĩ số.",
  CLASS_ARCHIVED: "Lớp đã lưu trữ.", INVALID_ROW: "Dữ liệu không hợp lệ.",
};

const subscribe = () => () => {};
const browserReady = () => true;
const serverReady = () => false;

export function StudentImport({ classId }: { classId: string }) {
  const ready = useSyncExternalStore(subscribe, browserReady, serverReady);
  const [preview, setPreview] = useState<Preview>([]);
  const [results, setResults] = useState<Results>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function read(file: File | undefined) {
    setPreview([]);
    setResults([]);
    setMessage("");
    if (!file) return;
    setBusy(true);
    try {
      const result = await postImport<Awaited<ReturnType<typeof previewImport>>>("preview", classId, await readWorkbook(file));
      if (result.rows) setPreview(result.rows);
      else setMessage(result.error);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Không đọc được tệp Excel.");
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const result = await postImport<Awaited<ReturnType<typeof commitImport>>>("commit", classId,
        preview.filter((row) => !row.error).map((row) => row.row));
      if (result.rows) setResults(result.rows);
      else setMessage(result.error);
    } catch {
      setMessage("Không lưu được kết quả nhập.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="grid gap-4">
    <label className="grid gap-1">Tệp Excel<Input type="file" accept=".xlsx" disabled={busy || !ready} onChange={(event) => void read(event.target.files?.[0])} /></label>
    <p className="text-sm text-muted">Dùng trang tính đầu tiên, tối đa 200 học sinh. Cột bắt buộc là Họ tên. Các cột tùy chọn là Email, SĐT, Mã học sinh. Định dạng SĐT và mã là văn bản để giữ số 0 đầu.</p>
    {message && <p role="alert">{message}</p>}
    {preview.length > 0 && <div className="overflow-x-auto">
      <table className="w-full min-w-max text-left text-sm">
        <thead><tr>{["Dòng", "Họ tên", "Email", "SĐT", "Mã", "Kết quả"].map((heading) => <th className="border-b border-border p-2" key={heading}>{heading}</th>)}</tr></thead>
        <tbody>{preview.map((item, index) => {
          const saved = results.find((row) => row.row_number === item.row_number);
          return <tr key={index}>{[item.row_number, item.row.full_name, item.row.email, item.row.phone, item.row.student_code,
            saved ? (saved.ok ? "Đã nhập" : errors[saved.error ?? ""] ?? "Không nhập được") : item.error ?? "Sẵn sàng",
          ].map((value, column) => <td className="border-b border-border p-2" key={column}>{value}</td>)}</tr>;
        })}</tbody>
      </table>
    </div>}
    {results.length === 0 && preview.some((row) => !row.error) &&
      <Button disabled={busy} onClick={() => void save()} className="justify-self-start">Xác nhận nhập các dòng hợp lệ</Button>}
    {busy && <p role="status">Đang xử lý…</p>}
    {results.length > 0 && <p role="status">Đã nhập {results.filter((row) => row.ok).length}/{results.length} dòng đã xác nhận.</p>}
  </div>;
}
