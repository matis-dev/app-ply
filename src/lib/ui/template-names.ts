import { m } from '#lib/paraglide/messages.js';
import type { TemplateId } from '../templates';

export const templateNames: Record<TemplateId, { name: () => string; hint: () => string }> = {
	styled: { name: m.template_styled, hint: m.template_styled_hint },
	editorial: { name: m.template_editorial, hint: m.template_editorial_hint },
	swiss: { name: m.template_swiss, hint: m.template_swiss_hint },
	brief: { name: m.template_brief, hint: m.template_brief_hint },
	plain: { name: m.template_plain, hint: m.template_plain_hint }
};
