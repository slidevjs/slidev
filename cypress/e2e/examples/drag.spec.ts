context('Draggable elements', () => {
  for (const suffix of ['', '?print']) {
    it(`positions content-sized elements${suffix ? ' in print mode' : ''}`, () => {
      cy.visit(`/automatic-drag-width${suffix}`)

      cy.get('#drag-directive').should(($el) => {
        const el = $el[0]
        expect(el.style.left, 'left with element zoom').to.equal('96px')
        expect(el.style.top, 'top with element zoom').to.equal('144px')
        expect(el.style.width, 'inline width').to.equal('')
        expect(el.style.height, 'inline height').to.equal('')
      })

      cy.get('#drag-component').should(($el) => {
        expect($el[0].style.left).to.equal('120px')
        expect($el[0].style.top).to.equal('300px')
      })
      cy.get('#drag-frontmatter').should(($el) => {
        expect($el[0].style.left).to.equal('400px')
        expect($el[0].style.width).to.equal('120px')
        expect($el[0].style.height).to.equal('60px')
      })
      cy.get('#drag-fixed').should(($el) => {
        expect($el[0].style.width).to.equal('100px')
        expect($el[0].style.top).to.equal('300px')
      })
    })
  }

  it('keeps the drag box aligned as content grows and shrinks', () => {
    cy.viewport(780, 440)
    cy.visit('/automatic-drag-width')
    cy.get('#drag-component').dblclick()
    cy.get('#drag-component').then(($el) => {
      const el = $el[0]
      const initialWidth = el.offsetWidth

      function checkDragBox() {
        cy.get('#drag-control-container').should(($control) => {
          const rect = el.getBoundingClientRect()
          const box = $control[0].getBoundingClientRect()
          expect(box.left).to.be.closeTo(rect.left, 1)
          expect(box.top).to.be.closeTo(rect.top, 1)
          expect(box.width).to.be.closeTo(rect.width, 1)
          expect(box.height).to.be.closeTo(rect.height, 1)
        })
      }

      checkDragBox()
      cy.then(() => {
        el.textContent = 'A longer string that changes the content width'
        expect(el.offsetWidth).to.be.greaterThan(initialWidth)
      })
      checkDragBox()
      cy.then(() => {
        el.textContent = 'Short'
        expect(el.offsetWidth).to.be.lessThan(initialWidth)
        expect(el.style.left).to.equal('120px')
        expect(el.style.top).to.equal('300px')
      })
      checkDragBox()
    })
  })

  it('aligns the drag box and allows keyboard movement for an SVG with automatic height', () => {
    cy.viewport(780, 440)
    cy.intercept('POST', '**/__slidev/slides/*.json', { body: null })
    cy.visit('/automatic-drag-width')
    cy.get('#drag-svg').dblclick().then(($el) => {
      const el = $el[0]
      const rect = el.getBoundingClientRect()
      cy.get('#drag-control-container').should(($control) => {
        const box = $control[0].getBoundingClientRect()
        expect(box.top).to.be.closeTo(rect.top, 1)
        expect(box.height).to.be.closeTo(rect.height, 1)
      })
      cy.get('body').trigger('keydown', { eventConstructor: 'KeyboardEvent', code: 'ArrowDown', key: 'ArrowDown' })
      cy.wrap($el).should(() => {
        expect(el.getBoundingClientRect().top).to.be.greaterThan(rect.top)
      })
      cy.get('body').trigger('keyup', { eventConstructor: 'KeyboardEvent', code: 'ArrowDown', key: 'ArrowDown' })
    })
  })
})
