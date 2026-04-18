"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAppState } from "@/components/app-state-provider";
import type { AppSnapshot, Category, LeadStage } from "@/lib/types";

function parseCSVLine(line: string) {
  return (line.match(/(".*?"|[^,]+)(?=,|$)/g) || []).map((cell) =>
    cell.replace(/^"|"$/g, "").replace(/""/g, "\"").trim()
  );
}

function getCSVRowObject(headers: string[], values: string[]) {
  const row: Record<string, string> = {};
  headers.forEach((header, index) => {
    row[header] = values[index] || "";
  });
  return row;
}

function classifyText(input: string, categories: Category[]) {
  const lower = input.toLowerCase();
  const match = categories.find((category) => category.rules.some((rule) => lower.includes(rule.toLowerCase())));
  return match?.name ?? "Unmatched";
}

function titleCase(input: string) {
  return input
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\w\S*/g, (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
}

function buildCategoryRules(name: string) {
  const normalized = name.toLowerCase();
  const tokens = normalized.split(/\s+/).filter(Boolean);
  return Array.from(new Set([normalized, ...tokens])).slice(0, 6);
}

const defaultStages: LeadStage[] = ["New", "Contacted", "Replied", "Interested", "Qualified", "Won", "Lost"];

export function SettingsWorkspace({ snapshot }: { snapshot: AppSnapshot }) {
  const { replaceSnapshot, resetAllInfo: persistResetAllInfo, updateCategories } = useAppState();
  const [categories, setCategories] = useState(snapshot.categories);
  const [backupMessage, setBackupMessage] = useState("Choose a backup file to validate it before wiring persistence.");
  const [csvInfo, setCsvInfo] = useState({
    fileName: "No CSV chosen yet",
    headers: [] as string[],
    rows: [] as string[][],
    sampleObjects: [] as Record<string, string>[]
  });
  const [testText, setTestText] = useState("Mobile tire and alignment shop");
  const [newCategory, setNewCategory] = useState({ name: "", color: "#68aefc", rules: "" });
  const [aiPrefs, setAiPrefs] = useState({
    autoCreateCategories: true,
    autoCategorizeImportedLeads: true,
    autoGenerateLeadSummary: true,
    autoSuggestNextAction: true,
    preferredTone: "Direct and sharp",
    messageLength: "Short"
  });
  const [whatsAppSettings, setWhatsAppSettings] = useState({
    forceWhatsAppFirst: true,
    defaultStatus: "unknown",
    markNoWhatsAppAsLowPriority: true
  });
  const [leadStages, setLeadStages] = useState(defaultStages);
  const [formDefaults, setFormDefaults] = useState({
    defaultStage: "New",
    autoSummary: true,
    autoTagging: true,
    assignToSelectedCampaign: true
  });
  const [displayPrefs, setDisplayPrefs] = useState({
    density: "Compact",
    mobileMode: "Field Console",
    accent: "LeadOS Lime"
  });
  const [resetArmed, setResetArmed] = useState(false);

  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const resetTimerRef = useRef<number | null>(null);

  const detectedCategory = useMemo(() => classifyText(testText, categories), [testText, categories]);
  const uniqueCsvCategories = useMemo(() => {
    const values = new Set<string>();
    csvInfo.sampleObjects.forEach((row) => {
      [
        row.categoryname,
        row.category_1,
        row.category_2,
        row.category_3,
        row.category_4,
        row.category_5,
        row.category_6,
        row.category_7,
        row.category_8,
        row.category_9,
        row.category_10
      ].forEach((value) => {
        if (value?.trim()) values.add(titleCase(value));
      });
    });
    return Array.from(values);
  }, [csvInfo.sampleObjects]);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  function exportBackup() {
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "leados-backup.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  function handleBackupFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (loadEvent) => {
      try {
        const parsed = JSON.parse(String(loadEvent.target?.result || "{}")) as AppSnapshot;
        replaceSnapshot(parsed);
        setBackupMessage(`Backup looks valid. Keys found: ${Object.keys(parsed).join(", ")}`);
      } catch {
        setBackupMessage("Backup file is not valid JSON.");
      }
      event.target.value = "";
    };
    reader.readAsText(file);
  }

  function handleCsvFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (loadEvent) => {
      const text = String(loadEvent.target?.result || "");
      const lines = text.split(/\r?\n/).filter((line) => line.trim());
      if (!lines.length) {
        setCsvInfo({ fileName: file.name, headers: [], rows: [], sampleObjects: [] });
        event.target.value = "";
        return;
      }
      const headers = parseCSVLine(lines[0]).map((item) => item.trim());
      const rows = lines.slice(1, 6).map((row) => parseCSVLine(row));
      const sampleObjects = rows.map((row) =>
        getCSVRowObject(headers.map((item) => item.toLowerCase()), row)
      );
      setCsvInfo({
        fileName: file.name,
        headers,
        rows,
        sampleObjects
      });
      if (aiPrefs.autoCreateCategories) {
        const foundCategories = new Set<string>();
        sampleObjects.forEach((row) => {
          [
            row.categoryname,
            row.category_1,
            row.category_2,
            row.category_3,
            row.category_4,
            row.category_5,
            row.category_6,
            row.category_7,
            row.category_8,
            row.category_9,
            row.category_10
          ].forEach((value) => {
            if (value?.trim()) foundCategories.add(titleCase(value));
          });
        });

        if (foundCategories.size) {
          const apply = (current: Category[]) => {
            const next = [...current];
            Array.from(foundCategories).forEach((name) => {
              if (!next.some((category) => category.name.toLowerCase() === name.toLowerCase())) {
                next.push({
                  id: `cat-auto-${Date.now()}-${name}`,
                  name,
                  color: "#b28cff",
                  rules: buildCategoryRules(name)
                });
              }
            });
            return next;
          };
          setCategories(apply);
          updateCategories(apply);
        }
      }
      event.target.value = "";
    };
    reader.readAsText(file);
  }

  function runAiCategoryCreation() {
    if (!uniqueCsvCategories.length) return;
    const apply = (current: Category[]) => {
      const next = [...current];
      uniqueCsvCategories.forEach((name) => {
        if (!next.some((category) => category.name.toLowerCase() === name.toLowerCase())) {
          next.push({
            id: `cat-ai-${Date.now()}-${name}`,
            name,
            color: "#b28cff",
            rules: buildCategoryRules(name)
          });
        }
      });
      return next;
    };
    setCategories(apply);
    updateCategories(apply);
  }

  function handleResetAllInfo() {
    if (resetArmed) {
      if (resetTimerRef.current) {
        window.clearTimeout(resetTimerRef.current);
      }
      setResetArmed(false);
      persistResetAllInfo();
      setCategories([]);
      setBackupMessage("All in-app settings info was reset. Import a CSV or backup to rebuild the state.");
      setCsvInfo({
        fileName: "No CSV chosen yet",
        headers: [],
        rows: [],
        sampleObjects: []
      });
      setTestText("");
      setNewCategory({ name: "", color: "#68aefc", rules: "" });
      setAiPrefs({
        autoCreateCategories: true,
        autoCategorizeImportedLeads: true,
        autoGenerateLeadSummary: true,
        autoSuggestNextAction: true,
        preferredTone: "Direct and sharp",
        messageLength: "Short"
      });
      setWhatsAppSettings({
        forceWhatsAppFirst: true,
        defaultStatus: "unknown",
        markNoWhatsAppAsLowPriority: true
      });
      setLeadStages(defaultStages);
      setFormDefaults({
        defaultStage: "New",
        autoSummary: true,
        autoTagging: true,
        assignToSelectedCampaign: true
      });
      setDisplayPrefs({
        density: "Compact",
        mobileMode: "Field Console",
        accent: "LeadOS Lime"
      });
      return;
    }

    setResetArmed(true);
    setBackupMessage("Tap Reset All Info again within 5 seconds to confirm.");
    resetTimerRef.current = window.setTimeout(() => {
      setResetArmed(false);
      setBackupMessage("Choose a backup file to validate it before wiring persistence.");
    }, 5000);
  }

  return (
    <div className="stack">
      <input
        ref={backupInputRef}
        type="file"
        accept=".json"
        style={{ display: "none" }}
        onChange={handleBackupFile}
      />
      <input
        ref={csvInputRef}
        type="file"
        accept=".csv"
        style={{ display: "none" }}
        onChange={handleCsvFile}
      />

      <section className="card">
        <div className="section-head">
          <div>
            <div className="eyebrow">Backup and import</div>
            <h2>Keep the old safety nets</h2>
          </div>
        </div>
        <div className="button-row">
          <button className="ghost-button primary" type="button" onClick={exportBackup}>Export Backup</button>
          <button className="tiny-button" type="button" onClick={() => backupInputRef.current?.click()}>Import Backup File</button>
          <button className="ghost-button red" type="button" onClick={handleResetAllInfo}>
            {resetArmed ? "Tap Again to Reset All Info" : "Reset All Info"}
          </button>
        </div>
        <div className="text-list-item">{backupMessage}</div>
      </section>

      <section className="card">
        <div className="section-head">
          <div>
            <div className="eyebrow">CSV mapping settings</div>
            <h2>File-based import, not pasted text</h2>
          </div>
        </div>
        <div className="button-row">
          <button className="ghost-button primary" type="button" onClick={() => csvInputRef.current?.click()}>Choose CSV File</button>
          <button className="tiny-button" type="button" onClick={runAiCategoryCreation}>AI Create Categories From CSV</button>
        </div>
        <div className="text-list-item">Current file: {csvInfo.fileName}</div>
        <div className="mini-grid">
          <div className="mini-card">
            <strong>Headers</strong>
            <p>{csvInfo.headers.join(", ") || "No CSV chosen yet"}</p>
          </div>
          <div className="mini-card">
            <strong>Auto-category preview</strong>
            <p>{csvInfo.rows[0]?.join(" | ") ?? "No row preview yet"}</p>
          </div>
        </div>
        <div className="text-list">
          <div className="text-list-item">The importer expects OG-style CSV headers like `title`, `phone`, `city`, `categoryName`, `category_1` to `category_10`, `website`, and `email_1`.</div>
          <div className="text-list-item">Duplicate leads should be skipped during import, just like the old LeadOS flow.</div>
        </div>
      </section>

      <section className="card">
        <div className="section-head">
          <div>
            <div className="eyebrow">Category settings</div>
            <h2>Category rules and auto-categorization</h2>
          </div>
        </div>
        <div className="toolbar-grid four-up">
          <input className="control-input" placeholder="Category name" value={newCategory.name} onChange={(event) => setNewCategory((current) => ({ ...current, name: event.target.value }))} />
          <input className="control-input" placeholder="Color" value={newCategory.color} onChange={(event) => setNewCategory((current) => ({ ...current, color: event.target.value }))} />
          <input className="control-input" placeholder="Rules: comma separated" value={newCategory.rules} onChange={(event) => setNewCategory((current) => ({ ...current, rules: event.target.value }))} />
          <button
            className="ghost-button primary"
            type="button"
            onClick={() => {
              if (!newCategory.name.trim()) return;
              const apply = (current: Category[]) => [
                ...current,
                {
                  id: `cat-${Date.now()}`,
                  name: newCategory.name.trim(),
                  color: newCategory.color,
                  rules: newCategory.rules.split(",").map((rule) => rule.trim()).filter(Boolean)
                }
              ];
              setCategories(apply);
              updateCategories(apply);
              setNewCategory({ name: "", color: "#68aefc", rules: "" });
            }}
          >
            Add Category
          </button>
        </div>
        <div className="text-list">
          {categories.map((category) => (
            <div key={category.id} className="text-list-item">
              <strong>{category.name}</strong>
              <br />
              Rules: {category.rules.join(", ")}
            </div>
          ))}
        </div>
        <div className="mini-grid">
          <div className="mini-card">
            <strong>Test text</strong>
            <textarea className="notes-box compact-textarea" value={testText} onChange={(event) => setTestText(event.target.value)} />
          </div>
          <div className="mini-card">
            <strong>Detected category</strong>
            <p>{detectedCategory}</p>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="section-head">
          <div>
            <div className="eyebrow">AI preferences</div>
            <h2>Let AI create and apply category logic</h2>
          </div>
        </div>
        <div className="mini-grid">
          <div className="mini-card">
            <strong>Auto-create categories</strong>
            <p>{aiPrefs.autoCreateCategories ? "Enabled" : "Disabled"}</p>
          </div>
          <div className="mini-card">
            <strong>Auto-categorize imports</strong>
            <p>{aiPrefs.autoCategorizeImportedLeads ? "Enabled" : "Disabled"}</p>
          </div>
          <div className="mini-card">
            <strong>Lead summaries</strong>
            <p>{aiPrefs.autoGenerateLeadSummary ? "Enabled" : "Disabled"}</p>
          </div>
          <div className="mini-card">
            <strong>Next-action suggestions</strong>
            <p>{aiPrefs.autoSuggestNextAction ? "Enabled" : "Disabled"}</p>
          </div>
        </div>
        <div className="button-row">
          <button className="tiny-button" type="button" onClick={() => setAiPrefs((current) => ({ ...current, autoCreateCategories: !current.autoCreateCategories }))}>Toggle auto-create</button>
          <button className="tiny-button" type="button" onClick={() => setAiPrefs((current) => ({ ...current, autoCategorizeImportedLeads: !current.autoCategorizeImportedLeads }))}>Toggle auto-categorize</button>
        </div>
      </section>

      <section className="card">
        <div className="section-head">
          <div>
            <div className="eyebrow">Lead stage customization</div>
            <h2>Current stage set</h2>
          </div>
        </div>
        <div className="text-list">
          {leadStages.map((stage) => (
            <div key={stage} className="text-list-item">{stage}</div>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="section-head">
          <div>
            <div className="eyebrow">WhatsApp behavior settings</div>
            <h2>Keep the system WhatsApp-first</h2>
          </div>
        </div>
        <div className="mini-grid">
          <div className="mini-card"><strong>Force WhatsApp first</strong><p>{whatsAppSettings.forceWhatsAppFirst ? "Enabled" : "Disabled"}</p></div>
          <div className="mini-card"><strong>Default WA status</strong><p>{whatsAppSettings.defaultStatus}</p></div>
          <div className="mini-card"><strong>No WhatsApp fallback</strong><p>{whatsAppSettings.markNoWhatsAppAsLowPriority ? "Lower priority" : "No change"}</p></div>
        </div>
      </section>

      <section className="card">
        <div className="section-head">
          <div>
            <div className="eyebrow">Form defaults</div>
            <h2>Instant form behavior</h2>
          </div>
        </div>
        <div className="mini-grid">
          <div className="mini-card"><strong>Default stage</strong><p>{formDefaults.defaultStage}</p></div>
          <div className="mini-card"><strong>Auto summary</strong><p>{formDefaults.autoSummary ? "Enabled" : "Disabled"}</p></div>
          <div className="mini-card"><strong>Auto tagging</strong><p>{formDefaults.autoTagging ? "Enabled" : "Disabled"}</p></div>
          <div className="mini-card"><strong>Assign to selected campaign</strong><p>{formDefaults.assignToSelectedCampaign ? "Enabled" : "Disabled"}</p></div>
        </div>
      </section>

      <section className="card">
        <div className="section-head">
          <div>
            <div className="eyebrow">Theme and display</div>
            <h2>Operator display defaults</h2>
          </div>
        </div>
        <div className="mini-grid">
          <div className="mini-card"><strong>Density</strong><p>{displayPrefs.density}</p></div>
          <div className="mini-card"><strong>Mobile mode</strong><p>{displayPrefs.mobileMode}</p></div>
          <div className="mini-card"><strong>Accent</strong><p>{displayPrefs.accent}</p></div>
          <div className="mini-card"><strong>Legacy sync path</strong><p>Backup/export bridge</p></div>
        </div>
      </section>
    </div>
  );
}
