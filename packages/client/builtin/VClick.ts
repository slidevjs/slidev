/**
 * <v-click/> click animations component
 *
 * Learn more: https://sli.dev/guide/animations.html#click-animation
 */

import type { RawAtValue } from '@slidev/types'
import type { PropType, VNode } from 'vue'
import { defineComponent, h, Text, withDirectives } from 'vue'
import { CLICKS_MAX } from '../constants'
import { useClickRange } from '../modules/v-click'
import { flattenChildren, VClickMount } from '../modules/v-click-mount'
import VClicks, { clickModifiers } from './VClicks'

export default defineComponent({
  props: {
    at: {
      type: [Number, String, Array, Boolean] as PropType<RawAtValue>,
      default: '+1',
    },
    hide: {
      type: Boolean,
      default: false,
    },
    /**
     * Mount the content when its click is reached and unmount it when it's hidden,
     * instead of only toggling its visibility.
     */
    mount: {
      type: Boolean,
      default: false,
    },
    /**
     * Remove hidden content from layout while keeping it mounted.
     */
    displayNone: {
      type: Boolean,
      default: false,
    },
    /**
     * @deprecated use `animation` instead
     */
    fade: {
      type: Boolean,
      default: false,
    },
    animation: {
      type: String,
      default: undefined,
    },
    wrapText: {
      type: Function as PropType<(text: VNode) => VNode>,
      default: (text: VNode) => h('span', text),
    },
  },
  setup() {
    return {
      rangeClick: useClickRange(),
    }
  },
  render() {
    if (this.mount) {
      return h(
        VClickMount,
        {
          at: this.at,
          hide: this.hide,
          animation: this.fade
            ? `${this.animation ?? ''} fade`
            : this.animation,
          wrapText: this.wrapText,
        },
        {
          default: () => this.$slots.default?.(),
        },
      )
    }

    if (Array.isArray(this.at)) {
      const modifiers = clickModifiers(this)
      return flattenChildren(this.$slots.default?.()).map(child => withDirectives(
        h(child.type === Text
          ? this.wrapText(child)
          : child),
        [
          [
            this.rangeClick,
            this.at,
            '',
            modifiers,
          ],
        ],
      ))
    }

    return h(
      VClicks,
      {
        every: CLICKS_MAX,
        at: this.at as string | number,
        hide: this.hide,
        fade: this.fade,
        animation: this.animation,
        displayNone: this.displayNone,
        handleSpecialElements: false,
      },
      {
        default: () =>
          this.$slots.default?.().map(v =>
            v.type === Text
              ? this.wrapText(v)
              : v,
          ),
      },
    )
  },
})
