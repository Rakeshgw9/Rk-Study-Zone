import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { humanizeKey, parseSyllabusJson, syllabusToPlainText } from '../src/lib/syllabusFormat.js'
import {
  MATERIAL_TYPES,
  extractSubjects,
  filterAndGroupMaterials,
  formatMaterialTimestamp,
  normalizeMaterialType,
  validatePrepMaterial,
} from '../src/lib/prepMaterials.js'

test('Feature 1: parseSyllabusJson parses standard syllabus schema with parts, sections, and topics', () => {
  const sample = JSON.stringify({
    title: 'OAVS PET Complete Syllabus',
    exam: 'OAVS Recruitment',
    subject: 'Physical Education',
    syllabusType: 'Official',
    parts: [
      {
        part: 'Part A',
        title: 'Foundations of Physical Education',
        sections: [
          {
            id: '1',
            title: 'History & Principles',
            topics: ['Meaning and Objectives', 'Olympic Movement'],
          },
          {
            id: '2',
            title: 'Anatomy & Physiology',
            topics: ['Skeletal System', 'Muscular System'],
          },
        ],
      },
    ],
  })

  const parsed = parseSyllabusJson(sample, 'syllbus.json', 'application/json')
  assert.equal(parsed.isStructured, true)
  assert.equal(parsed.title, 'OAVS PET Complete Syllabus')
  assert.equal(parsed.exam, 'OAVS Recruitment')
  assert.equal(parsed.subject, 'Physical Education')
  assert.equal(parsed.syllabusType, 'Official')
  assert.equal(parsed.parts.length, 1)
  assert.equal(parsed.parts[0].partLabel, 'Part A')
  assert.equal(parsed.parts[0].sections.length, 2)
  assert.deepEqual(
    parsed.parts[0].sections[0].topics.map((t) => t.text),
    ['Meaning and Objectives', 'Olympic Movement']
  )

  const txt = syllabusToPlainText(parsed)
  assert.match(txt, /OAVS PET Complete Syllabus/)
  assert.match(txt, /Exam: OAVS Recruitment/)
  assert.match(txt, /Subject: Physical Education/)
  assert.match(txt, /Syllabus Type: Official/)
  assert.match(txt, /Part A — Foundations of Physical Education/)
  assert.match(txt, /1\. History & Principles/)
  assert.match(txt, /• Meaning and Objectives/)
  assert.equal(txt.includes('{'), false)
  assert.equal(txt.includes('}'), false)
})

test('Feature 1: parseSyllabusJson handles generic nested keys and top-level arrays without raw JSON', () => {
  const generic = JSON.stringify({
    courseTitle: 'Web Development Track',
    examName: 'Certification',
    units: [
      {
        name: 'React Basics',
        items: [
          { title: 'Components', subtopics: ['Functional Components', 'Props'] },
          'Hooks Overview',
        ],
      },
    ],
    totalMarks: 100,
  })

  const parsed = parseSyllabusJson(generic, 'web.json', 'application/json')
  assert.equal(parsed.isStructured, true)
  assert.equal(parsed.title, 'Web Development Track')
  assert.equal(parsed.exam, 'Certification')
  assert.equal(parsed.meta.some((m) => m.label === 'Total Marks' && m.value === '100'), true)
  assert.equal(parsed.parts[0].sections[0].title, 'React Basics')
  assert.equal(parsed.parts[0].sections[0].topics[0].text, 'Components')
  assert.deepEqual(parsed.parts[0].sections[0].topics[0].subtopics, ['Functional Components', 'Props'])

  const arrParsed = parseSyllabusJson(JSON.stringify([{ title: 'Module 1', topics: ['Intro', 'Setup'] }]), 'mod.json', 'application/json')
  assert.equal(arrParsed.isStructured, true)
  assert.equal(arrParsed.parts[0].sections[0].title, 'Module 1')
})

test('Feature 1: parseSyllabusJson falls back gracefully for invalid JSON or plain text', () => {
  const badJson = parseSyllabusJson('{ "title": "Broken', 'syllbus.json', 'application/json')
  assert.equal(badJson.isStructured, false)
  assert.equal(badJson.plainText, '{ "title": "Broken')

  const plain = parseSyllabusJson('Unit 1: Basics\n- Topic A', 'syllabus.txt', 'text/plain')
  assert.equal(plain.isStructured, false)
  assert.match(plain.plainText, /Unit 1: Basics/)
  assert.equal(humanizeKey('syllabusType'), 'Syllabus Type')
})

test('Feature 2: Prep Materials validation, subject extraction, filtering, and grouping', () => {
  assert.deepEqual(MATERIAL_TYPES, ['Note', 'JSON Guide', 'Reference', 'Other'])
  assert.equal(normalizeMaterialType('Unknown'), 'Note')

  const bad = validatePrepMaterial({ heading: '   ', subject: 'Math', materialType: 'Note', content: '' })
  assert.equal(bad.ok, false)

  const ok = validatePrepMaterial({
    heading: 'Unit 1 JSON Template',
    subject: 'Reasoning',
    materialType: 'JSON Guide',
    content: '{"sections":[]}',
  })
  assert.equal(ok.ok, true)
  assert.equal(ok.value.materialType, 'JSON Guide')

  const items = [
    { id: '1', heading: 'Old Math Note', subject: 'Math', materialType: 'Note', content: 'Algebra', updatedAt: 1000 },
    { id: '2', heading: 'New Math Guide', subject: 'math', materialType: 'JSON Guide', content: 'Geometry JSON', updatedAt: 3000 },
    { id: '3', heading: 'English Ref', subject: 'English', materialType: 'Reference', content: 'Grammar rules', updatedAt: 2000 },
  ]

  assert.deepEqual(extractSubjects(items), ['English', 'Math'])

  const allGroups = filterAndGroupMaterials(items)
  assert.equal(allGroups.length, 2)
  assert.equal(allGroups[0].subject, 'English')
  assert.equal(allGroups[1].subject, 'Math')
  assert.equal(allGroups[1].items[0].id, '2')

  const filtered = filterAndGroupMaterials(items, { subject: 'Math', query: 'geometry' })
  assert.equal(filtered.length, 1)
  assert.equal(filtered[0].items.length, 1)
  assert.equal(filtered[0].items[0].id, '2')

  assert.ok(formatMaterialTimestamp(Date.now()).length > 4)
})

test('Wiring: SyllabusModal, SidePanels, BuilderPage, Firestore rules, and stylesheet', () => {
  const sylModal = readFileSync(new URL('../src/components/student/SyllabusModal.jsx', import.meta.url), 'utf8')
  assert.ok(sylModal.includes('parseSyllabusJson'))
  assert.ok(sylModal.includes('syllabusToPlainText'))
  assert.ok(sylModal.includes('syl-type-badge'))
  assert.ok(sylModal.includes('Download (.txt)'))

  const sidePanels = readFileSync(new URL('../src/components/builder/SidePanels.jsx', import.meta.url), 'utf8')
  const delIdx = sidePanels.indexOf('Delete Chapter')
  const prepIdx = sidePanels.indexOf('Prep Materials')
  assert.ok(delIdx > 0 && prepIdx > delIdx, 'Prep Materials must appear right below Delete Chapter')
  assert.ok(sidePanels.includes('Save notes, JSON guides & references'))

  const builderPage = readFileSync(new URL('../src/pages/BuilderPage.jsx', import.meta.url), 'utf8')
  assert.ok(builderPage.includes('PrepMaterialsModal'))
  assert.ok(builderPage.includes('openPrepMaterials'))

  const svc = readFileSync(new URL('../src/services/prepMaterialsService.js', import.meta.url), 'utf8')
  assert.ok(svc.includes("'portalMaterials'"))
  assert.ok(svc.includes("'items'"))

  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')
  assert.ok(rules.includes('match /portalMaterials/{portalId}'))
  assert.ok(rules.includes('canEditPortal(portalId)'))

  const css = readFileSync(new URL('../src/styles/prepAndSyllabus.css', import.meta.url), 'utf8')
  assert.ok(css.includes('[data-theme="light"] .syl-doc'))
  assert.ok(css.includes('[data-theme="light"] .prep-group'))
})
