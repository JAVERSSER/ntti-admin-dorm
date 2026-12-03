"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Download, FileUp, Upload } from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { parseCsv } from "@/lib/csv";
import { RESIDENT_COLUMNS, RESIDENT_COLUMN_HELP, checkResidentTable } from "@/lib/resident-csv";
import { importResidents } from "./actions";
import { useT } from "@/i18n/client";

type Result = { ok: boolean; message: string; file: string };

/** Made-up example rows, used only when the dormitory has fewer than two residents (as in the downloaded sample). */
const MADE_UP: string[][] = [
  ["A101", "សុខ ដារា", "012 345 678", "Bachelor's degree", "Information Technology", "Year 1", "NTTI", ""],
  ["A102", "Chan Sophea", "", "Bachelor's degree", "Accounting", "Year 2", "NTTI", ""],
];

/**
 * Upload many residents at once from an Excel (.xlsx) or CSV file that follows the sample file exactly.
 * The dialog explains the columns, offers the sample, and shows whether the upload passed or was rejected.
 */
export function UploadButton({ examples = [] }: { examples?: string[][] }) {
  // The first two current residents, like the downloaded sample; made-up rows fill in when there are fewer.
  const preview = [...examples, ...MADE_UP.slice(examples.length)].slice(0, 2);
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const router = useRouter();
  const t = useT();

  function finish(r: Result) {
    setResult(r);
    if (r.ok) toast.success(r.message);
    else toast.error(r.message);
  }

  async function upload(file: File) {
    setResult(null);
    const isXlsx = /\.xlsx$/i.test(file.name);
    if (!isXlsx && !/\.csv$/i.test(file.name)) {
      finish({
        ok: false,
        file: file.name,
        message: t(
          /\.xls$/i.test(file.name)
            ? "Rejected: old Excel files (.xls) are not supported. In Excel choose File → Save As → “Excel Workbook (.xlsx)”, then upload that."
            : "Rejected: upload the sample Excel (.xlsx) or a .csv file that follows it.",
        ),
      });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      finish({ ok: false, file: file.name, message: t("Rejected: the file is too large (max 2 MB).") });
      return;
    }
    // Check a CSV's layout in the browser first, so a wrong file is rejected at once (Excel files are checked on the server).
    const layoutError = isXlsx ? null : checkResidentTable(parseCsv(await file.text()), t);
    if (layoutError) {
      finish({ ok: false, file: file.name, message: layoutError });
      return;
    }
    const fd = new FormData();
    fd.set("file", file);
    startTransition(async () => {
      try {
        const res = await importResidents(fd);
        finish({ ok: res.ok, file: file.name, message: t(res.ok ? (res.message ?? "Upload passed.") : res.error) });
        if (res.ok) router.refresh();
      } catch {
        finish({ ok: false, file: file.name, message: t("Network or server error. Please try again.") });
      }
    });
  }

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setResult(null);
          setOpen(true);
        }}
      >
        <Upload className="h-4 w-4" /> {t("Upload")}
      </Button>

      <Modal
        open={open}
        onClose={() => !pending && setOpen(false)}
        size="xl"
        title={t("Upload residents")}
        description={t("Add many residents at once with the sample Excel file (or a CSV). The file must follow the sample exactly: the same {n} columns, in the same order, with no extra columns.", { n: RESIDENT_COLUMNS.length })}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
              {t("Close")}
            </Button>
            <Button loading={pending} onClick={() => input.current?.click()}>
              <FileUp className="h-4 w-4" /> {t("Choose file (.xlsx or .csv)")}
            </Button>
          </>
        }
      >
        <input
          ref={input}
          type="file"
          accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void upload(file);
          }}
        />

        <div className="space-y-5">
          {result && (
            <div
              role={result.ok ? "status" : "alert"}
              className={
                result.ok
                  ? "flex gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
                  : "flex gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
              }
            >
              {result.ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" /> : <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />}
              <div className="min-w-0">
                <p className="font-semibold">{t(result.ok ? "Upload passed" : "Upload rejected")}</p>
                <p className="mt-0.5 text-sm">{result.message}</p>
                <p className="mt-1 truncate text-xs opacity-75">{result.file}</p>
              </div>
            </div>
          )}

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-slate-900">{t("Sample file")}</p>
              <a href="/residents/sample" className={buttonClasses("secondary", "sm")} download>
                <Download className="h-3.5 w-3.5" /> {t("Download sample (Excel)")}
              </a>
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-xs">
                <thead className="bg-slate-50">
                  <tr>
                    {RESIDENT_COLUMNS.map((c) => (
                      <th key={c} className="whitespace-nowrap px-3 py-2 text-left font-mono font-semibold text-slate-900">
                        {c}
                        {RESIDENT_COLUMN_HELP[c].required && <span className="text-red-600"> *</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.map((row, i) => (
                    <tr key={i} className="border-t border-slate-100">
                      {row.map((v, j) => (
                        <td key={j} className="whitespace-nowrap px-3 py-1.5 text-slate-600">
                          {v || <span className="text-slate-300">—</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <p className="mb-2 font-semibold text-slate-900">{t("Columns")}</p>
            <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              {RESIDENT_COLUMNS.map((c) => (
                <li key={c}>
                  <span className="font-mono font-semibold text-slate-900">{c}</span>
                  {RESIDENT_COLUMN_HELP[c].required ? <span className="text-red-600"> * {t("required")}</span> : null}
                  <span className="text-slate-500"> — {t(RESIDENT_COLUMN_HELP[c].help)}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800/50">
            <p className="font-semibold text-slate-900">{t("Rules")}</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              <li>{t("Only the sample file, or a file from “Export Excel”, can be uploaded. Other files (such as “Export pay status” or reports) are rejected.")}</li>
              <li>{t("Keep the first row exactly as in the sample. Adding, removing, renaming or moving a column is rejected.")}</li>
              <li>{t("One resident per row. A resident already in the same room with the same name is updated, not added twice.")}</li>
              <li>{t("Fill the “Students” sheet of the sample and upload that .xlsx file as it is. A CSV must be saved as “CSV UTF-8” so Khmer names stay correct.")}</li>
              <li>{t("If any row has a problem, nothing is imported, so you can fix the file and upload it again.")}</li>
            </ul>
          </div>
        </div>
      </Modal>
    </>
  );
}
