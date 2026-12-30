/// <reference types="node" />
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { blankPage, ordered, pagePoint, plainText, textBlock } from './canvas.ts'

test('plain text preserves marks, paragraph boundaries, checklist text and code in reading order', () => {
  const text = textBlock('', {x:0,y:0,w:200,h:90})
  text.content.content = [
    {type:'paragraph', content:[{type:'text',text:'Hello '},{type:'text',text:'world',marks:[{type:'bold'}]}]},
    {type:'taskList',content:[{type:'taskItem',content:[{type:'paragraph',content:[{type:'text',text:'Check'}]}]}]},
  ]
  assert.equal(plainText({blocks:[{...text,type:'code',y:120,code:'let i = 1'},text,
    {...text,type:'image',imageId:'private'}],ink:[]}), 'Hello world\nCheck\nlet i = 1')
})
test('page coordinates account for scale and scroll offset and clamp to paper', () => {
  const rect = {left:10,top:-100,width:320,height:440}
  assert.deepEqual(pagePoint(170,120,rect), {x:400,y:550})
  assert.deepEqual(pagePoint(-50,450,rect), {x:0,y:1100})
})
test('pages sort by numeric position and stable id without mutating input', () => {
  const page = blankPage('note', 10)
  const pages = [{...page,id:'b'}, {...page,id:'a'}, {...page,id:'z',position:2}]
  assert.deepEqual(ordered(pages).map(p => p.id), ['z','a','b'])
  assert.deepEqual(pages.map(p => p.id), ['b','a','z'])
})
