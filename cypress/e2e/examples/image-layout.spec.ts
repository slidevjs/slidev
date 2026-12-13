context('Image layouts', () => {
  const slides = [
    { page: 20, side: 'left', width: '30%' },
    { page: 21, side: 'right', width: '30%' },
    { page: 22, side: 'left', width: '50%' },
    { page: 23, side: 'right', width: '50%' },
    { page: 24, side: 'left', width: '320px' },
    { page: 25, side: 'right', width: '320px' },
  ] as const

  for (const { page, side, width } of slides) {
    it(`shows a ${width} image column on the ${side}`, () => {
      cy.viewport(980, 552)
      cy.visit(`/${page}`)
      cy.get('#slideshow .slidev-page-active .slidev-layout.default').should(([content]) => {
        const slide = content.closest('#slide-content')!.getBoundingClientRect()
        const image = side === 'left'
          ? content.previousElementSibling!
          : content.nextElementSibling!
        const rect = image.getBoundingClientRect()
        const value = Number.parseFloat(width)
        const expectedWidth = width.endsWith('%')
          ? slide.width * value / 100
          : value

        expect(rect.width, 'image column width').to.be.closeTo(expectedWidth, 1)
        expect(rect[side], 'outer edge of the image column').to.be.closeTo(slide[side], 1)
        expect(content.getBoundingClientRect().width, 'content column width').to.be.closeTo(slide.width - rect.width, 1)
      })
    })
  }
})
