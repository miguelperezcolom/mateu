// The first answer starts expanded.
using Mateu.Uidl;

[UI("visitor-questions")]
public class VisitorQuestions : IComponentTreeSupplier
{
    public IComponent Component() => new Faq
    {
        Items =
        [
            new FaqItem { Question = "When do you open?", Answer = "At 10:00", Open = true },
            new FaqItem { Question = "Is entry free?", Answer = "On Sundays" },
        ],
    };
}
