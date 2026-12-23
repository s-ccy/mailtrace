import type { ContentBlock } from '../content/types'
import { Callout, type CalloutTone } from './Callout'
import { RichText } from './RichText'
import { RfcText } from './RfcText'

const CALLOUT_TONES: Record<Extract<ContentBlock, { type: 'callout' }>['tone'], { tone: CalloutTone; title: string }> = {
  info: { tone: 'info', title: 'Note' },
  tip: { tone: 'accent', title: 'Tip' },
  warning: { tone: 'warning', title: 'Warning' },
  standard: { tone: 'info', title: 'What the standard says' },
  simplification: { tone: 'neutral', title: 'Simplified model' },
  practice: { tone: 'success', title: 'Common industry practice' },
}

interface ContentBlocksProps {
  blocks: ContentBlock[]
  /** Heading level used for `subheading` blocks so the outline stays in order. */
  subheadingLevel?: 3 | 4
}

export function ContentBlocks({ blocks, subheadingLevel = 3 }: ContentBlocksProps) {
  return (
    <>
      {blocks.map((block, index) => (
        <ContentBlockView key={index} block={block} subheadingLevel={subheadingLevel} />
      ))}
    </>
  )
}

function ContentBlockView({ block, subheadingLevel }: { block: ContentBlock; subheadingLevel: 3 | 4 }) {
  switch (block.type) {
    case 'paragraph':
      return <RichText as="p" text={block.text} className="lesson-block" />
    case 'subheading': {
      const Heading = `h${subheadingLevel}` as const
      return (
        <Heading className="lesson-block">
          <RichText text={block.text} />
        </Heading>
      )
    }
    case 'list': {
      const List = block.ordered ? 'ol' : 'ul'
      return (
        <List className="lesson-block">
          {block.items.map((item, index) => (
            <RichText key={index} as="li" text={item} />
          ))}
        </List>
      )
    }
    case 'callout': {
      const config = CALLOUT_TONES[block.tone]
      return (
        <Callout tone={config.tone} title={<RfcText text={block.title ?? config.title} />} className="lesson-block">
          <RichText as="p" text={block.text} />
        </Callout>
      )
    }
    case 'code':
      return (
        <figure className="lesson-block" style={{ margin: 0 }}>
          {block.caption && (
            <figcaption className="figure-caption">
              <RichText text={block.caption} />
            </figcaption>
          )}
          <pre className="pre-wrap">
            <code><RfcText text={block.code} /></code>
          </pre>
        </figure>
      )
    case 'table':
      return (
        <div className="table-wrap lesson-block" role="region" aria-label={block.caption} tabIndex={0}>
          <table className="table">
            <caption>
              <RichText text={block.caption} />
            </caption>
            <thead>
              <tr>
                {block.headers.map((header, index) => (
                  <th key={index} scope="col">
                    <RichText text={header} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex}>
                      <RichText text={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case 'diagram':
      return (
        <figure className="card card--compact lesson-block" style={{ margin: 0 }}>
          <figcaption>
            <p className="kicker">Diagram</p>
            <strong>
              <RichText text={block.title} />
            </strong>
            <RichText as="p" className="small muted" text={block.description} />
          </figcaption>
          <ol className="flow" aria-label={`${block.title} — steps in order`}>
            {block.steps.map((step, index) => (
              <li key={index}>
                <span className="flow__label">
                  <RichText text={step.label} />
                </span>
                {step.detail && (
                  <span className="flow__detail">
                    <RichText text={step.detail} />
                  </span>
                )}
              </li>
            ))}
          </ol>
        </figure>
      )
    case 'example':
      return (
        <div className="card card--compact lesson-block" style={{ borderLeft: '4px solid var(--accent)' }}>
          <p className="kicker">Example</p>
          <p>
            <strong>
              <RichText text={block.title} />
            </strong>
          </p>
          <RichText as="p" text={block.text} />
          {block.code && (
            <pre className="pre-wrap">
              <code><RfcText text={block.code} /></code>
            </pre>
          )}
        </div>
      )
  }
}
