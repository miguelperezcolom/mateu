using System.Linq;
using Mateu.Core.Authoring;
using Xunit;

namespace Mateu.Tests;

// A step's `when:` (flows that wait): the Java reference's warnings (UidlValidatorTest).
public class StepConditionValidationTests
{
    [Theory]
    [InlineData("viewModel: com.acme.Orders\ntype: VerticalLayout\ncontent: []\nactions:\n  - id: go\n    steps:\n      - type: RunAction\n        actionId: save\n        onSuccess:\n          - type: Navigate\n            route: /x\n            when: state.items.filter(i => i.open).length > 0\n      - type: Emit\n        event: done\n        when: \"state.name.trim().toLowerCase().includes('a(b)') && Math.max(state.a, 1) > 0\"\n      - type: MarkClean\n        when: state.total.toFixed(2) > 0\n", "unsupported_condition,unsupported_condition", "$.actions[0].steps[0].onSuccess[0].when", "uses a function (=>)")]
    [InlineData("type: AppShell\ntitle: Shop\nactions:\n  - id: go\n    steps:\n      - type: Navigate\n        route: /a\n        when: state.total > 0\n      - type: Navigate\n        route: /b\n        when: \"appState.tenant == 'state.x' && route.id != null\"\n", "menu_condition_reads_page", "$.actions[0].steps[0].when", "a menu flow has no page")]
    [InlineData("type: VerticalLayout\ncontent: []\nactions:\n  - id: go\n    steps:\n      - type: MarkClean\n        when: state.total > 0\n", "", null, null)]
    public void Step_conditions_warn_as_the_reference_does(string yaml, string warnings, string? path, string? contains)
    {
        var report = UidlValidator.Default.Validate(yaml);
        Assert.Empty(report["errors"]!.AsArray());
        var found = report["warnings"]!.AsArray().Select(w => (string)w!["code"]!).ToArray();
        Assert.Equal(warnings.Length == 0 ? new string[0] : warnings.Split(','), found);
        if (path is not null)
        {
            Assert.Equal(path, (string?)report["warnings"]![0]!["path"]);
            Assert.Contains(contains!, (string?)report["warnings"]![0]!["message"]);
        }
    }

    [Theory]
    [InlineData("x => 1", "a function (=>)")]
    [InlineData("parseInt(state.a) > 0", "parseInt()")]
    [InlineData("Math.random() > 0", "Math.random()")]
    [InlineData("state.total.toFixed(2) > 0", ".toFixed()")]
    [InlineData("state?.a?.startsWith('x')", null)]
    public void Names_the_call_it_does_not_allow(string expr, string? expected) =>
        Assert.Equal(expected, UidlValidator.UnsupportedConditionCall(expr));
}
