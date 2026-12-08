context('NavControls', () => {
  // #2395: hidden auto-hide action bar must not intercept clicks on bottom-left slide links
  it('allows clicking bottom-left slide links while preserving corner hover and keyboard access', () => {
    cy.viewport(1280, 720)
    cy.visit('/20')

    cy.get('#slideshow .slidev-page-20 .cy-bottom-left-link')
      .should('be.visible')
      .then(($link) => {
        const rect = $link[0].getBoundingClientRect()
        const cx = rect.left + rect.width / 2
        const cyPos = rect.top + rect.height / 2

        cy.get('#slideshow .slidev-page-20 .cy-bottom-left-link').trigger('pointermove', {
          clientX: cx,
          clientY: cyPos,
          bubbles: true,
        })

        cy.get('#slide-container nav')
          .parent()
          .should('have.css', 'opacity', '0')
          .and('have.css', 'pointer-events', 'none')

        cy.document().then((doc) => {
          const hit = doc.elementFromPoint(cx, cyPos)
          expect(hit === $link[0] || $link[0].contains(hit)).to.equal(true)
        })
      })

    cy.get('#slideshow .slidev-page-20 .cy-bottom-left-link').click()
    cy.url().should('include', '#bottom-left-clicked')

    // Even a link inside the bottom-left 48x48 trigger corner must remain clickable
    cy.get('#slideshow .slidev-page-20 .cy-corner-link')
      .should('be.visible')
      .then(($link) => {
        const rect = $link[0].getBoundingClientRect()
        cy.get('#slideshow .slidev-page-20 .cy-corner-link').trigger('pointermove', {
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
          bubbles: true,
        })
        cy.get('#slide-container nav')
          .parent()
          .should('have.css', 'opacity', '0')
          .and('have.css', 'pointer-events', 'none')
      })

    cy.get('#slideshow .slidev-page-20 .cy-corner-link').click()
    cy.url().should('include', '#corner-clicked')

    // Hovering empty space in the bottom-left corner reveals NavControls
    cy.get('#slide-container').trigger('pointermove', {
      clientX: 4,
      clientY: 716,
      bubbles: true,
    })
    cy.get('#slide-container nav')
      .parent()
      .should('have.css', 'opacity', '1')
      .and('have.css', 'pointer-events', 'auto')

    cy.get('#slide-container nav button[title="Go to previous slide"]').click()
    cy.url().should('include', '/19')
  })

  it('reveals NavControls on keyboard focus', () => {
    cy.viewport(1280, 720)
    cy.visit('/20')

    cy.get('#slide-container nav button[title="Go to previous slide"]').focus()
    cy.get('#slide-container nav')
      .parent()
      .should('have.css', 'opacity', '1')
      .and('have.css', 'pointer-events', 'auto')
  })
})
