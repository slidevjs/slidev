context('Image layouts', () => {
  const slides = [
    { page: 20, side: 'left', fraction: 0.3 },
    { page: 21, side: 'right', fraction: 0.3 },
    { page: 22, side: 'left', fraction: 0.5 },
    { page: 23, side: 'right', fraction: 0.5 },
  ] as const

  for (const { page, side, fraction } of slides) {
    it(`shows a ${fraction * 100}% image column on the ${side}`, () => {
      cy.viewport(980, 552)
      cy.visit(`/${page}`)
      cy.get('#slideshow .slidev-page-active .slidev-layout.default').should(([content]) => {
        const slide = content.closest('#slide-content')!.getBoundingClientRect()
        const image = side === 'left'
          ? content.previousElementSibling!
          : content.nextElementSibling!
        const rect = image.getBoundingClientRect()

        expect(rect.width, 'image column width').to.be.closeTo(slide.width * fraction, 1)
        expect(rect[side], 'outer edge of the image column').to.be.closeTo(slide[side], 1)
      })
    })
  }
})
