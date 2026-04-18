"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { LEAD_STAGE_ORDER } from "@/lib/types";
import type { Campaign, Client, LeadStage, LeadWithRelations, WhatsAppStatus } from "@/lib/types";

function getNextAction(stage: LeadStage, whatsappStatus: WhatsAppStatus) {
  if (whatsappStatus === "unknown") return "Check WhatsApp first";
  if (whatsappStatus === "no") return "Deprioritize or use alternate channel";
  if (stage === "New") return "Send first message";
  if (stage === "Contacted") return "Push for a reply";
  if (stage === "Replied") return "Nudge toward interest";
  if (stage === "Interested") return "Sharpen the offer";
  if (stage === "Qualified") return "Close with a trial";
  if (stage === "Won") return "Keep delivery tight";
  return "Archive and revisit later";
}

function buildWhatsAppUrl(phone: string) {
  const digits = phone.replace(/[^\d]/g, "");
  return digits ? `https://wa.me/${digits}` : "#";
}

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

export function PipelineWorkspace({
  clients,
  campaigns,
  initialLeads,
  initialClientId = "",
  initialCampaignId = "",
  title,
  description,
  onLeadsChange
}: {
  clients: Client[];
  campaigns: Campaign[];
  initialLeads: LeadWithRelations[];
  initialClientId?: string;
  initialCampaignId?: string;
  title: string;
  description: string;
  onLeadsChange?: (updater: (current: LeadWithRelations[]) => LeadWithRelations[]) => void;
}) {
  const [leads, setLeads] = useState(initialLeads);
  const [clientId, setClientId] = useState(initialClientId);
  const [campaignId, setCampaignId] = useState(initialCampaignId);
  const [search, setSearch] = useState("");
  const [selectedLeadId, setSelectedLeadId] = useState(initialLeads[0]?.id ?? "");
  const [clearArmed, setClearArmed] = useState(false);
  const baselineRef = useRef<Record<string, LeadWithRelations>>(
    Object.fromEntries(
      initialLeads.map((lead) => [
        lead.id,
        { ...lead, tags: [...lead.tags], previousMessages: [...lead.previousMessages] }
      ])
    )
  );
  const clearTimerRef = useRef<number | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (clearTimerRef.current) {
        window.clearTimeout(clearTimerRef.current);
      }
    };
  }, []);

  const filteredCampaigns = useMemo(
    () => campaigns.filter((campaign) => !clientId || campaign.clientId === clientId),
    [campaigns, clientId]
  );

  const visibleLeads = useMemo(
    () =>
      leads.filter((lead) => {
        const haystack = `${lead.name} ${lead.businessName} ${lead.niche} ${lead.city} ${lead.client.name} ${lead.campaign.name}`.toLowerCase();
        return (!clientId || lead.clientId === clientId)
          && (!campaignId || lead.campaignId === campaignId)
          && (!search || haystack.includes(search.toLowerCase()));
      }),
    [leads, clientId, campaignId, search]
  );

  const selectedLead = visibleLeads.find((lead) => lead.id === selectedLeadId) ?? visibleLeads[0] ?? null;

  function updateLead(leadId: string, patch: Partial<LeadWithRelations>) {
    setLeads((current) => {
      const next = current.map((lead) => (lead.id === leadId ? { ...lead, ...patch } : lead));
      onLeadsChange?.(() => next);
      return next;
    });
  }

  function resetLead(leadId: string) {
    const baseline = baselineRef.current[leadId];
    if (baseline) {
      setLeads((current) => {
        const next = current.map((lead) =>
          lead.id === leadId
            ? { ...baseline, tags: [...baseline.tags], previousMessages: [...baseline.previousMessages] }
            : lead
        );
        onLeadsChange?.(() => next);
        return next;
      });
      return;
    }

    setLeads((current) => {
      const next = current.map((lead) =>
        lead.id === leadId
          ? {
              ...lead,
              leadStage: "New" as LeadStage,
              whatsappStatus: "unknown" as WhatsAppStatus,
              priority: "medium" as LeadWithRelations["priority"],
              score: 48,
              aiNextAction: "Check WhatsApp first and start the lead again from a clean state.",
              lastContactedAt: "",
              nextFollowUpAt: "",
              previousMessages: []
            }
          : lead
      );
      onLeadsChange?.(() => next);
      return next;
    });
  }

  function beginClearAllLeads() {
    if (clearArmed) {
      if (clearTimerRef.current) {
        window.clearTimeout(clearTimerRef.current);
      }
      setClearArmed(false);
      setLeads([]);
      onLeadsChange?.(() => []);
      setSelectedLeadId("");
      return;
    }

    setClearArmed(true);
    clearTimerRef.current = window.setTimeout(() => {
      setClearArmed(false);
    }, 5000);
  }

  function openCsvPicker() {
    csvInputRef.current?.click();
  }

  function importCsvFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (loadEvent) => {
      const text = String(loadEvent.target?.result || "");
      const lines = text.split(/\r?\n/).filter((line) => line.trim());
      if (!lines.length) {
        event.target.value = "";
        return;
      }

      const headers = parseCSVLine(lines[0]).map((item) => item.trim().toLowerCase());
      const selectedClient = clients.find((client) => client.id === clientId) ?? clients[0];
      const selectedCampaign = campaigns.find((campaign) => campaign.id === campaignId)
        ?? campaigns.find((campaign) => campaign.clientId === selectedClient?.id)
        ?? campaigns[0];

      if (!selectedClient || !selectedCampaign) {
        event.target.value = "";
        return;
      }

      let added = 0;
      const importedLeads: LeadWithRelations[] = [];

      lines.slice(1).forEach((line) => {
        const clean = parseCSVLine(line);
        const row = getCSVRowObject(headers, clean);
        const name = row.title || row.name || clean[0] || "";
        if (!name) return;

        const phone = row.phone || row.phoneunformatted || "";
        const duplicate = leads.some(
          (lead) =>
            lead.businessName.toLowerCase() === name.toLowerCase()
            && (phone ? lead.phone === phone : true)
        );
        if (duplicate) return;

        const address = row.address || [row.street, row.city, row.state, row.postalcode, row.countrycode].filter(Boolean).join(", ");
        const city = row.city || "";
        const importedCategory = row.categoryname
          || row.category_1
          || row.category_2
          || row.category_3
          || row.category_4
          || row.category_5
          || row.category_6
          || row.category_7
          || row.category_8
          || row.category_9
          || row.category_10
          || selectedClient.niche;

        const importedLead: LeadWithRelations = {
          id: `csv_${Date.now()}_${added}`,
          clientId: selectedClient.id,
          campaignId: selectedCampaign.id,
          name,
          businessName: name,
          phone,
          email: row.email || row.email_1 || "",
          address,
          city,
          niche: importedCategory,
          source: "CSV Import",
          whatsappStatus: "unknown",
          leadStage: "New",
          priority: "medium",
          tags: ["csv-import"],
          notes: [row.website ? `Website: ${row.website}` : "", row.email_1 ? `Email: ${row.email_1}` : ""]
            .filter(Boolean)
            .join("\n"),
          aiSummary: `${name} was imported from CSV and should be checked for WhatsApp before outreach.`,
          aiNextAction: "Check WhatsApp first, then send a short first-touch message.",
          score: 52,
          lastContactedAt: "",
          nextFollowUpAt: "",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          previousMessages: [],
          client: selectedClient,
          campaign: selectedCampaign
        };

        baselineRef.current[importedLead.id] = {
          ...importedLead,
          tags: [...importedLead.tags],
          previousMessages: [...importedLead.previousMessages]
        };
        importedLeads.push(importedLead);
        added += 1;
      });

      if (importedLeads.length) {
        setLeads((current) => {
          const next = [...importedLeads.reverse(), ...current];
          onLeadsChange?.(() => next);
          return next;
        });
        setSelectedLeadId(importedLeads[0].id);
      }

      event.target.value = "";
    };

    reader.readAsText(file);
  }

  return (
    <div className="stack">
      <section className="card page-title">
        <div className="eyebrow">Pipeline</div>
        <h1>{title}</h1>
        <p>{description}</p>
        <input
          ref={csvInputRef}
          type="file"
          accept=".csv"
          style={{ display: "none" }}
          onChange={importCsvFile}
        />
        <div className="button-row toolbar-actions">
          <button className="ghost-button primary" type="button" onClick={openCsvPicker}>
            CSV Import
          </button>
          <button className="ghost-button red" type="button" onClick={beginClearAllLeads}>
            {clearArmed ? "Tap Again to Clear All Leads" : "Clear All Leads"}
          </button>
          {selectedLead ? (
            <button className="ghost-button red" type="button" onClick={() => resetLead(selectedLead.id)}>
              Reset Lead
            </button>
          ) : null}
        </div>
        <div className="toolbar-grid four-up">
          <select className="control-input" value={clientId} onChange={(event) => { setClientId(event.target.value); setCampaignId(""); }}>
            <option value="">All clients</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>{client.name}</option>
            ))}
          </select>
          <select className="control-input" value={campaignId} onChange={(event) => setCampaignId(event.target.value)}>
            <option value="">All campaigns</option>
            {filteredCampaigns.map((campaign) => (
              <option key={campaign.id} value={campaign.id}>{campaign.name}</option>
            ))}
          </select>
          <input
            className="control-input"
            placeholder="Search leads, businesses, cities"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <div className="inline-stat">
            <strong>{visibleLeads.length}</strong>
            <span>Visible leads</span>
          </div>
        </div>
        <div className="csv-import-panel">
          <span className="mini-copy">CSV import now follows the old LeadOS pattern: choose a `.csv` file, map common headers like `title`, `phone`, `city`, and `categoryName`, skip duplicates, and import into the current client/campaign context.</span>
          <span className="mini-copy">`Clear All Leads` uses the same two-tap safety idea as the original reset flow, so you can wipe the current board and reimport fresh leads.</span>
        </div>
      </section>

      <section className="workspace-grid">
        <div className="stack">
          <section className="card">
            <div className="section-head">
              <div>
                <div className="eyebrow">Stage board</div>
                <h2>Move fast, stay clear</h2>
              </div>
              <span>WhatsApp-first, stage-aware, campaign-aware</span>
            </div>
            <div className="lead-board lead-board-seven">
              {LEAD_STAGE_ORDER.map((stage) => {
                const stageLeads = visibleLeads.filter((lead) => lead.leadStage === stage);
                return (
                  <section key={stage} className="lead-column">
                    <div className="lead-column-header">
                      <div className="lead-column-title">{stage}</div>
                      <span>{stageLeads.length}</span>
                    </div>
                    {stageLeads.length === 0 ? (
                      <div className="empty-state"><div className="mini-copy">No leads here yet.</div></div>
                    ) : (
                      stageLeads.map((lead) => (
                        <article
                          key={lead.id}
                          className={`lead-card selectable-card ${selectedLead?.id === lead.id ? "selected-card" : ""}`}
                          onClick={() => setSelectedLeadId(lead.id)}
                        >
                          <div className="lead-card-top">
                            <div>
                              <h3>{lead.businessName}</h3>
                              <div className="lead-card-sub">{lead.client.name}</div>
                            </div>
                            <span className={`pill ${lead.priority === "high" ? "danger" : lead.priority === "medium" ? "info" : "muted"}`}>
                              {lead.priority}
                            </span>
                          </div>
                          <div className="lead-card-sub">{lead.campaign.name}</div>
                          <div className="wa-row">
                            <span className={`wa-status ${lead.whatsappStatus === "yes" ? "wa-yes" : lead.whatsappStatus === "no" ? "wa-no" : "wa-unknown"}`}>
                              {lead.whatsappStatus === "yes" ? "Has WhatsApp" : lead.whatsappStatus === "no" ? "No WhatsApp" : "WA Unknown"}
                            </span>
                            <span className="lead-score">{lead.score}/100</span>
                          </div>
                          <div className="score-bar"><span style={{ width: `${lead.score}%` }} /></div>
                          <div className="lead-card-sub">{getNextAction(lead.leadStage, lead.whatsappStatus)}</div>
                          <div className="button-row">
                            <a className="tiny-button" href={buildWhatsAppUrl(lead.phone)} target="_blank" rel="noreferrer">WhatsApp</a>
                            <button className="tiny-button" type="button" onClick={(event) => { event.stopPropagation(); updateLead(lead.id, { whatsappStatus: "yes" }); }}>Has WA</button>
                            <button className="tiny-button" type="button" onClick={(event) => { event.stopPropagation(); updateLead(lead.id, { leadStage: stage === "Lost" || stage === "Won" ? stage : LEAD_STAGE_ORDER[Math.min(LEAD_STAGE_ORDER.indexOf(stage) + 1, LEAD_STAGE_ORDER.length - 1)] }); }}>Advance</button>
                          </div>
                        </article>
                      ))
                    )}
                  </section>
                );
              })}
            </div>
          </section>
        </div>

        <aside className="stack">
          {selectedLead ? (
            <>
              <section className="card detail-panel">
                <div className="section-head">
                  <div>
                    <div className="eyebrow">Lead detail</div>
                    <h2>{selectedLead.name}</h2>
                  </div>
                  <div className="button-row">
                    <Link href={`/app/leads/${selectedLead.id}`}>Open full view</Link>
                    <button className="panel-close-btn" type="button" onClick={() => setSelectedLeadId("")}>×</button>
                  </div>
                </div>
                <div className="mini-grid">
                  <div className="mini-card"><strong>Client</strong><p>{selectedLead.client.name}</p></div>
                  <div className="mini-card"><strong>Campaign</strong><p>{selectedLead.campaign.name}</p></div>
                  <div className="mini-card"><strong>Stage</strong><p>{selectedLead.leadStage}</p></div>
                  <div className="mini-card"><strong>Follow-up</strong><p>{selectedLead.nextFollowUpAt ? new Date(selectedLead.nextFollowUpAt).toLocaleDateString() : "Not set"}</p></div>
                </div>
                <div className="button-row">
                  <a className="ghost-button primary" href={buildWhatsAppUrl(selectedLead.phone)} target="_blank" rel="noreferrer">Open WhatsApp</a>
                  <button className="ghost-button blue" type="button" onClick={() => updateLead(selectedLead.id, { leadStage: "Contacted" })}>Mark Contacted</button>
                  <button className="ghost-button purple" type="button" onClick={() => updateLead(selectedLead.id, { leadStage: "Qualified" })}>Move Qualified</button>
                  <button className="ghost-button red" type="button" onClick={() => resetLead(selectedLead.id)}>Reset Lead</button>
                </div>
                <div className="text-list">
                  <div className="text-list-item"><strong>AI Summary</strong><br />{selectedLead.aiSummary}</div>
                  <div className="text-list-item"><strong>AI Next Action</strong><br />{selectedLead.aiNextAction}</div>
                </div>
              </section>
              <section className="card">
                <div className="section-head">
                  <div>
                    <div className="eyebrow">Notes</div>
                    <h2>Execution context</h2>
                  </div>
                </div>
                <div className="text-list">
                  <div className="text-list-item">{selectedLead.notes}</div>
                  {selectedLead.previousMessages.map((message, index) => (
                    <div key={`${selectedLead.id}-message-${index}`} className="text-list-item">{message}</div>
                  ))}
                </div>
              </section>
            </>
          ) : null}
        </aside>
      </section>
    </div>
  );
}
