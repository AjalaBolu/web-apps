/// <reference types="node" />
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Schema } from '@tiptap/pm/model'
import { extractFlowText, textPositions } from './flowProof.ts'

const schema = new Schema({nodes: {
  doc: {content: 'block+'}, paragraph: {group: 'block', content: 'inline*'},
  text: {group: 'inline'}, hardBreak: {group: 'inline', inline: true},
  horizontalRule: {group: 'block'}, codeBlock: {group: 'block', content: 'text*'},
}, marks: {bold: {}}})
const paragraph = schema.node('paragraph', null, [
  schema.text('é'), schema.node('hardBreak'), schema.text('👩‍🔬', [schema.mark('bold')]),
])
test('extract literal code, inline and page breaks, and the intentional empty block', () => {
  const doc = schema.node('doc', null, [paragraph, schema.node('codeBlock', null,
    schema.text('\tline  \n')), schema.node('horizontalRule'), schema.node('paragraph')])
  assert.equal(extractFlowText(doc), 'é\n👩‍🔬\n\tline  \n\n\f\n')
})
test('map rendered UTF-16 offsets past an inline break in a nested block', () => {
  assert.deepEqual(textPositions(paragraph, 7), [8, 10, 11, 12, 13, 14])
})
