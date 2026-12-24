export interface PrintableSection {
  heading: string;
  content?: string;
  bullets?: string[];
}

export interface PrintableDocumentData {
  title: string;
  metadata: string[];
  sections: PrintableSection[];
}

interface PrintableDocumentProps {
  document: PrintableDocumentData;
}

export default function PrintableDocument({
  document,
}: PrintableDocumentProps) {
  return (
    <article className="print-document" aria-label="Print preview document">
      <header>
        <p>BIBLIA TAKATIFU DESKTOP</p>
        <h1>{document.title}</h1>
        {document.metadata.filter(Boolean).map((item) => (
          <div className="print-document-meta" key={item}>
            {item}
          </div>
        ))}
      </header>
      {document.sections.map((section) => (
        <section key={section.heading}>
          <h2>{section.heading}</h2>
          {section.content ? <p>{section.content}</p> : null}
          {section.bullets ? (
            <ul>
              {section.bullets.map((bullet, index) => (
                <li key={`${index}:${bullet}`}>{bullet}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
    </article>
  );
}
