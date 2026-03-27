export function renderTemplate(template, variables) {
    return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
        const val = variables[key];
        if (val === undefined)
            return `{{${key}}}`;
        return typeof val === 'string' ? val : JSON.stringify(val);
    });
}
//# sourceMappingURL=types.js.map