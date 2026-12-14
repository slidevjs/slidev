# Page 1

Hello World

<!--
Speaker notes for Page 1
-->

---

# Page 2

```html
<style>
p {
  color: red;
}
</style>
```

`<p>` should have a green border, but no red text

<style>
p {
  border: 1px solid green;
}
</style>

<!--
Speaker notes for Page 2
-->

---
src: sub/page1.md
---

This will be ignored

---
src: sub/page2.md
background: https://sli.dev/demo-cover.png
---

---

# Page 5

```html
<div>{{$slidev.nav.currentPage}}</div>
```

Current Page: {{$slidev.nav.currentPage}}

---

# Page 6

<v-clicks>

- A
- B
- C

</v-clicks>

<v-clicks>

1. C
2. B
3. A

</v-clicks>

---

# Page 7

$$
\begin{aligned}
\frac{D \boldsymbol{v}}{D t}=&-\frac{1}{\rho} \operatorname{grad} p+\frac{\mu}{\rho} \Delta \boldsymbol{v}+\frac{\lambda+\mu}{\rho} \operatorname{grad} \Theta+\frac{\Theta}{\rho} \operatorname{grad}(\lambda+\mu) \\
&+\frac{1}{\rho} \operatorname{grad}(\boldsymbol{v} \cdot \operatorname{grad} \mu)+\frac{1}{\rho} \operatorname{rot}(\boldsymbol{v} \times \operatorname{grad} \mu)-\frac{1}{\rho} \boldsymbol{v} \Delta \mu+\boldsymbol{g}
\end{aligned}
$$

---
layout: two-cols
---

::right::

# Right

<b>Right</b>

:: default ::

# Left

Left

---

# Page 9

<div class="cy-content">
  <div v-click="3">A</div>
  <div v-click="2">B</div>
  <div v-click="1">C</div>
  <div v-click.hide="4">D</div>
  <v-click hide><div>E</div></v-click>
</div>

---

# Page 10

<div class="cy-content-hide">
  <div v-click-hide>A</div>
  <div v-click-hide>B</div>
  <div v-click>C</div>
  <div v-click-hide>D</div>
</div>

---

# Page 11

<div class="cy-depth">
<v-clicks depth="3">

- A
  - B
    - C
    - D
  - E
  - F
    - G
    - H
- I

</v-clicks>

<v-clicks>

- J
- K
- L

</v-clicks>
</div>

---

# Page 12

<v-clicks>
  <ul><li>A</li><li>B</li></ul>
</v-clicks>

<wrap-in-clicks>
  <ul><li>A</li><li>B</li></ul>
</wrap-in-clicks>

<wrap-in-clicks>

- A
- B

</wrap-in-clicks>

---

# Page 13

<div class="cy-wrapdecorate">
<wrap-in-clicks-decorate>
  <li>E</li>
  <li>F</li>
</wrap-in-clicks-decorate>

(the next is kept for a future patch but not animating the nesting)

<wrap-in-component-in-clicks>
  <li>step i</li>
  <li>step j</li>
</wrap-in-component-in-clicks>
</div>

---

# Page 14

<div class="cy-animation-presets">
  <div v-click.fade.up>fade-up</div>
  <div v-click.scale>scale</div>
  <div v-click.none>none</div>
</div>

---
clickAnimation: fade down
---

# Page 15

<div class="cy-animation-frontmatter">
  <div v-click>from-frontmatter</div>
</div>

---
clickAnimation: foo
---

# Page 16

<div class="cy-animation-hierarchy">
  <div v-click>frontmatter-invalid-foo</div>
  <div v-click.fade.right>modifier-overrides-frontmatter</div>
  <div v-click.none>modifier-none-overrides-frontmatter</div>
  <div v-click.scale>modifier-scale-overrides-frontmatter</div>
</div>

---

# Page 17

<div class="cy-code-in-vclick">
<v-click>

```ts {*}
const answer = 42
```

</v-click>
</div>

---
layout: iframe
url: about:blank
---

---

# Page 19

<div class="cy-mount">
  <div v-click>A</div>
  <div v-click.mount class="cy-mount-b">B</div>
  <div v-after.mount class="cy-mount-c">C</div>
  <div v-click.mount="[3, 5]" class="cy-mount-d">D</div>
  <div v-click.mount.hide="3" class="cy-mount-e">E</div>
  <v-click mount at="4" animation="up"><div class="cy-mount-f">F</div></v-click>
  <template v-click.mount="4"><div class="cy-mount-g">G</div><div class="cy-mount-h">H</div></template>
</div>

---

# Page 20

```mermaid
graph LR
  A[Start] --> B[End]
```

---
routeAlias: automatic-drag-width
zoom: 1.25
dragPos:
  auto-width: 400,220,_,60
---

# Automatic drag width

<div id="drag-directive" v-drag="[120,180,NaN,NaN]" class="border-2 p-2" style="zoom: 1.25"><span>Short</span></div>

<v-drag id="drag-component" pos="120,300,_,_,25">Component width</v-drag>

<div id="drag-frontmatter" v-drag="'auto-width'" style="width: 120px">Frontmatter width</div>

<div id="drag-fixed" v-drag="[400,300,100,NaN]">Fixed width</div>

<svg id="drag-svg" viewBox="0 0 100 50" v-drag="[650,150,100,NaN]"><rect width="80" height="35" fill="red" /></svg>

---
routeAlias: image-left-30
layout: image-left
image:
  src: '#2563eb'
  width: 30%
---

# Image left

---
routeAlias: image-right-30
layout: image-right
image:
  src: '#2563eb'
  width: 30%
---

# Image right

---
routeAlias: image-left-default
layout: image-left
image: '#2563eb'
---

# Image left with default width

---
routeAlias: image-right-default
layout: image-right
image: '#2563eb'
---

# Image right with default width

---
routeAlias: image-left-320px
layout: image-left
image:
  src: '#2563eb'
  width: 320px
---

# Image left with fixed width

---
routeAlias: image-right-320px
layout: image-right
image:
  src: '#2563eb'
  width: 320px
---

# Image right with fixed width

---
routeAlias: image-left-options
layout: image-left
class: custom-content-col
image:
  src: '#2563eb'
  width: 30%
  height: 240px
  class: custom-image-box
  style:
    opacity: 0.5
    borderRadius: 12px
---

# Image left with object options

---
routeAlias: image-right-string-style
layout: image-right
class: custom-content-col
image:
  src: '#2563eb'
  width: 300
  height: 200
  class: custom-image-box
  style: 'opacity: 0.6; border-radius: 16px'
---

# Image right with string style

---
routeAlias: image-options
layout: image
image:
  src: '#2563eb'
  width: 480px
  height: 280px
  class: custom-image-root
  style:
    opacity: 0.75
    borderRadius: 10px
---

# Image layout with object options

---

# Page 31

<div class="cy-vswitch-open-ended">
  <v-switch>
    <template #0>Initial</template>
    <template #1>Intermediate</template>
    <template #2->Final</template>
  </v-switch>
  <div v-click>After 1</div>
  <div v-click="'+1'">After 2</div>
</div>
<div class="cy-vswitch-total">{{ $nav.clicksTotal }}</div>

---

# Page 32

End

---
routeAlias: v-click-display-none
---

# Display None

<div class="cy-display-none-directive">
  <p class="cy-dn-before">Before</p>
  <div v-click.display-none class="cy-dn-target">
    <input class="cy-dn-input" type="text" value="initial" />
  </div>
  <p class="cy-dn-after">After</p>
</div>

<div class="cy-display-none-component">
  <p class="cy-dnc-before">Before</p>
  <v-click display-none><p class="cy-dnc-target">Component</p></v-click>
  <p class="cy-dnc-after">After</p>
</div>

<div class="cy-display-none-control">
  <p class="cy-ctrl-before">Before</p>
  <p v-click class="cy-ctrl-target">Plain</p>
  <p class="cy-ctrl-after">After</p>
</div>

---
routeAlias: nav-controls-links
---

# Nav Controls Links

<a href="#bottom-left-clicked" class="e2e-bottom-left-link absolute bottom-2 left-32">Bottom-left link</a>
<a href="#corner-clicked" class="e2e-corner-link absolute bottom-2 left-2"><span>Corner link</span></a>
<button type="button" class="e2e-bottom-left-button absolute bottom-2 left-72" onclick="this.dataset.clicked = 'true'">Bottom-left button</button>
