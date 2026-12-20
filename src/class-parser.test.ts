/**
 * Class parser test suite. Run: npx tsx src/class-parser.test.ts
 * Plain assertions, no framework - mirrors mermaid-parser.test.ts.
 */
import { strict as assert } from "node:assert";
import { parseClass } from "./class-parser";
import type { GraphNode } from "./graph-model";

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ok - ${name}`);
  } catch (e) {
    console.error(`  FAIL - ${name}`);
    throw e;
  }
}

const byId = (nodes: GraphNode[], id: string) => nodes.find((n) => n.id === id)!;

/* ------------------------------------------------------------------ */

test("class declaration without a body creates a class node", () => {
  const { doc, warnings } = parseClass(`
classDiagram
  class Animal
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.nodes.length, 1);
  assert.equal(byId(doc.nodes, "Animal").kind, "class");
});

test("class body with members populates ext[\"class.members\"], not the label", () => {
  const { doc, warnings } = parseClass(`
classDiagram
  class Animal {
    +String name
    +makeSound() void
  }
`);
  assert.equal(warnings.length, 0);
  const animal = byId(doc.nodes, "Animal");
  assert.equal(animal.label, "Animal");
  assert.deepEqual(animal.ext?.["class.members"], ["+String name", "+makeSound() void"]);
});

test("<<interface>> stereotype sets kind to interface and is excluded from members", () => {
  const { doc } = parseClass(`
classDiagram
  class Shape {
    <<interface>>
    +draw()
  }
`);
  const shape = byId(doc.nodes, "Shape");
  assert.equal(shape.kind, "interface");
  assert.deepEqual(shape.ext?.["class.members"], ["+draw()"]);
});

test("<<abstract>> stereotype tags the node but keeps kind class", () => {
  const { doc } = parseClass(`
classDiagram
  class Vehicle {
    <<abstract>>
    +move()
  }
`);
  const v = byId(doc.nodes, "Vehicle");
  assert.equal(v.kind, "class");
  assert.ok(v.tags?.includes("abstract"));
});

test("colon-form member declaration implicitly creates the class", () => {
  const { doc, warnings } = parseClass(`
classDiagram
  Animal : +String name
`);
  assert.equal(warnings.length, 0);
  const animal = byId(doc.nodes, "Animal");
  assert.equal(animal.kind, "class");
  assert.deepEqual(animal.ext?.["class.members"], ["+String name"]);
});

test("inheritance edge points child -> parent (fixed direction)", () => {
  const { doc } = parseClass(`
classDiagram
  Animal <|-- Dog
`);
  const e = doc.edges[0];
  assert.equal(e.kind, "inheritance");
  assert.equal(e.source, "Dog");
  assert.equal(e.target, "Animal");
  assert.equal(e.directed, true);
});

test("realization maps to inheritance with the same child -> parent direction", () => {
  const { doc } = parseClass(`
classDiagram
  Shape <|.. Circle
`);
  const e = doc.edges[0];
  assert.equal(e.kind, "inheritance");
  assert.equal(e.source, "Circle");
  assert.equal(e.target, "Shape");
});

test("composition keeps left-to-right (whole -> part) order", () => {
  const { doc } = parseClass(`
classDiagram
  Car *-- Engine
`);
  const e = doc.edges[0];
  assert.equal(e.kind, "composition");
  assert.equal(e.source, "Car");
  assert.equal(e.target, "Engine");
  assert.equal(e.directed, true);
});

test("aggregation keeps left-to-right (whole -> part) order", () => {
  const { doc } = parseClass(`
classDiagram
  Team o-- Player
`);
  const e = doc.edges[0];
  assert.equal(e.kind, "aggregation");
  assert.equal(e.source, "Team");
  assert.equal(e.target, "Player");
});

test("association arrow keeps left-to-right order and captures a label", () => {
  const { doc } = parseClass(`
classDiagram
  Driver --> Car : drives
`);
  const e = doc.edges[0];
  assert.equal(e.kind, "association");
  assert.equal(e.source, "Driver");
  assert.equal(e.target, "Car");
  assert.equal(e.label, "drives");
  assert.equal(e.directed, true);
});

test("plain solid link is an undirected association", () => {
  const { doc } = parseClass(`
classDiagram
  Driver -- Car
`);
  assert.equal(doc.edges[0].kind, "association");
  assert.equal(doc.edges[0].directed, false);
});

test("dashed link is an undirected association", () => {
  const { doc } = parseClass(`
classDiagram
  Driver .. Car
`);
  assert.equal(doc.edges[0].kind, "association");
  assert.equal(doc.edges[0].directed, false);
});

test("dependency arrow classified as dependency, left-to-right", () => {
  const { doc } = parseClass(`
classDiagram
  Client ..> Service
`);
  const e = doc.edges[0];
  assert.equal(e.kind, "dependency");
  assert.equal(e.source, "Client");
  assert.equal(e.target, "Service");
  assert.equal(e.directed, true);
});

test("YAML frontmatter is skipped without warnings", () => {
  const { doc, warnings } = parseClass(`---
title: Bank example
---
classDiagram
  class Animal
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.nodes.length, 1);
});

test("suffix-form relationship arrows classify the same as their prefix-form equivalents", () => {
  const { doc, warnings } = parseClass(`
classDiagram
  classA --|> classB : Inheritance
  classC --* classD : Composition
  classE --o classF : Aggregation
  classK ..|> classL : Realization
`);
  assert.equal(warnings.length, 0);
  const [inh, comp, agg, real] = doc.edges;
  assert.equal(inh.kind, "inheritance");
  assert.equal(inh.source, "classA");
  assert.equal(inh.target, "classB");
  assert.equal(comp.kind, "composition");
  assert.equal(comp.source, "classD");
  assert.equal(comp.target, "classC");
  assert.equal(agg.kind, "aggregation");
  assert.equal(agg.source, "classF");
  assert.equal(agg.target, "classE");
  assert.equal(real.kind, "inheritance");
  assert.equal(real.source, "classK");
  assert.equal(real.target, "classL");
});

test("reversed association/dependency arrows (<--, <..) flip source and target", () => {
  const { doc } = parseClass(`
classDiagram
  classG <-- classH
  classK <.. classL
`);
  assert.equal(doc.edges[0].kind, "association");
  assert.equal(doc.edges[0].source, "classH");
  assert.equal(doc.edges[0].target, "classG");
  assert.equal(doc.edges[1].kind, "dependency");
  assert.equal(doc.edges[1].source, "classL");
  assert.equal(doc.edges[1].target, "classK");
});

test("namespace groups classes into a compound container", () => {
  const { doc, warnings } = parseClass(`
classDiagram
  namespace BaseShapes {
    class Triangle
    class Rectangle
  }
`);
  assert.equal(warnings.length, 0);
  const ns = byId(doc.nodes, "BaseShapes");
  assert.equal(ns.kind, "container");
  assert.equal(byId(doc.nodes, "Triangle").parent, "BaseShapes");
  assert.equal(byId(doc.nodes, "Rectangle").parent, "BaseShapes");
});

test("namespace with a bracketed label and nested namespaces", () => {
  const { doc, warnings } = parseClass(`
classDiagram
  namespace Auth["Authentication Service"] {
    class UserService
  }
`);
  assert.equal(warnings.length, 0);
  const ns = byId(doc.nodes, "Auth");
  assert.equal(ns.label, "Authentication Service");
});

test("class declared inside a namespace is still reachable from a top-level relation", () => {
  const { doc, warnings } = parseClass(`
classDiagram
  namespace Company {
    class Developer
  }
  class TechLead
  TechLead --> Developer : leads
`);
  assert.equal(warnings.length, 0);
  assert.equal(byId(doc.nodes, "Developer").parent, "Company");
  assert.equal(doc.edges[0].source, "TechLead");
  assert.equal(doc.edges[0].target, "Developer");
});

test("classDef and :::style suffixes are handled without warnings", () => {
  const { doc, warnings } = parseClass(`
classDiagram
  class Animal:::someclass
  classDef someclass fill:#f96
`);
  assert.equal(warnings.length, 0);
  assert.equal(byId(doc.nodes, "Animal").kind, "class");
});

test("bracket-label syntax sets a custom display label", () => {
  const { doc, warnings } = parseClass(`
classDiagram
  class Animal["Animal with a label"]
`);
  assert.equal(warnings.length, 0);
  assert.equal(byId(doc.nodes, "Animal").label, "Animal with a label");
});

test("direction directive sets layoutHints.direction", () => {
  const { doc } = parseClass(`
classDiagram
  direction LR
  Animal <|-- Dog
`);
  assert.equal(doc.layoutHints?.direction, "LR");
});

test("note lines are skipped without warnings", () => {
  const { doc, warnings } = parseClass(`
classDiagram
  note "just a note"
  note for Animal "some note text"
  class Animal
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.nodes.length, 1);
});

test("unmatched closing brace produces a warning, not a crash", () => {
  const { warnings } = parseClass(`
classDiagram
  class Animal
  }
`);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /`}` without open `class \{`/);
});

test("unclosed class body produces a warning", () => {
  const { warnings } = parseClass(`
classDiagram
  class Animal {
    +String name
`);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /Unclosed `class Animal \{`/);
});

test("missing classDiagram header produces a warning", () => {
  const { warnings } = parseClass(`class Animal`);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /No `classDiagram` header/);
});

test("unparseable line produces a warning and parsing continues", () => {
  const { doc, warnings } = parseClass(`
classDiagram
  class Animal
  this is not valid syntax
  class Dog
`);
  assert.equal(warnings.length, 1);
  assert.equal(doc.nodes.length, 2);
});

test("sourceRef line numbers survive", () => {
  const { doc } = parseClass(`
classDiagram
  Animal <|-- Dog
`);
  assert.equal(doc.edges[0].sourceRef?.startLine, 3);
});

test("meta.diagramKind is class, schemaVersion is 1.1", () => {
  const { doc } = parseClass(`
classDiagram
  class Animal
`);
  assert.equal(doc.schemaVersion, "1.1");
  assert.equal(doc.meta.diagramKind, "class");
});

test("classDiagram-v2 header variant is accepted", () => {
  const { warnings } = parseClass(`
classDiagram-v2
  class Animal
`);
  assert.equal(warnings.length, 0);
});

/* ------------------------------------------------------------------ */

console.log(`\n${passed} tests passed`);
