import Link from "next/link";
import { getActivityForLead, getLeadById } from "@/lib/data";

type LeadPageProps = {
  params: Promise<{ leadId: string }>;
};

export default async function LeadDetailPage({ params }: LeadPageProps) {
  const { leadId } = await params;
  const lead = await getLeadById(leadId);
  const activity = await getActivityForLead(leadId);

  if (!lead) {
    return (
      <section className="card empty-state">
        <h1>Lead not found</h1>
        <p>This lead id is not available in the current V1 dataset.</p>
      </section>
    );
  }

  return (
    <div className="stack">
      <section className="page-title card">
        <div className="eyebrow">Lead Detail</div>
        <h1>{lead.name}</h1>
        <p>{lead.client.name} / {lead.campaign.name} / {lead.niche}</p>
        <div className="button-row">
          <a className="button" href={`https://wa.me/${lead.phone.replace(/[^\d]/g, "")}`} target="_blank" rel="noreferrer">Open in WhatsApp</a>
          <Link href="/app/ai" className="button-secondary">Generate first message</Link>
          <Link href="/app/ai" className="button-secondary">Generate follow-up</Link>
        </div>
      </section>

      <section className="workspace-grid">
        <div className="stack">
          <section className="card">
            <div className="section-head">
              <div>
                <div className="eyebrow">Lead command view</div>
                <h2>Everything needed to work this lead</h2>
              </div>
            </div>
            <div className="mini-grid">
              <div className="mini-card"><strong>Phone</strong><p>{lead.phone || "-"}</p></div>
              <div className="mini-card"><strong>Email</strong><p>{lead.email || "-"}</p></div>
              <div className="mini-card"><strong>Business Type</strong><p>{lead.niche}</p></div>
              <div className="mini-card"><strong>Source</strong><p>{lead.source}</p></div>
              <div className="mini-card"><strong>Stage</strong><p>{lead.leadStage}</p></div>
              <div className="mini-card"><strong>WhatsApp</strong><p>{lead.whatsappStatus}</p></div>
              <div className="mini-card"><strong>Follow-up</strong><p>{lead.nextFollowUpAt ? new Date(lead.nextFollowUpAt).toLocaleDateString() : "Not set"}</p></div>
              <div className="mini-card"><strong>Tags</strong><p>{lead.tags.join(", ") || "-"}</p></div>
            </div>
          </section>

          <section className="card">
            <div className="section-head">
              <div>
                <div className="eyebrow">Notes</div>
                <h2>Lead intelligence</h2>
              </div>
            </div>
            <div className="text-list">
              <div className="text-list-item">{lead.notes}</div>
              {lead.previousMessages.map((message, index) => (
                <div key={`${lead.id}-message-${index}`} className="text-list-item">{message}</div>
              ))}
            </div>
          </section>
        </div>

        <aside className="stack">
          <section className="card">
            <div className="section-head">
              <div>
                <div className="eyebrow">AI outputs</div>
                <h2>Copilot guidance</h2>
              </div>
            </div>
            <div className="text-list">
              <div className="text-list-item"><strong>AI Summary</strong><br />{lead.aiSummary}</div>
              <div className="text-list-item"><strong>Next Action</strong><br />{lead.aiNextAction}</div>
            </div>
          </section>

          <section className="card">
            <div className="section-head">
              <div>
                <div className="eyebrow">Timeline</div>
                <h2>Activity log</h2>
              </div>
            </div>
            <div className="text-list">
              {activity.map((item) => (
                <div key={item.id} className="text-list-item">
                  <strong>{item.type}</strong>
                  <br />
                  {item.content}
                </div>
              ))}
            </div>
          </section>
        </aside>
      </section>
    </div>
  );
}
