// The shape places the review task on the diagram.
using Mateu.Uidl;

[UI("loan-process")]
public class LoanProcess : IComponentTreeSupplier
{
    public IComponent Component() => new Bpmn
    {
        Xml = """
            <bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"
              xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
              xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
              id="loan" targetNamespace="https://mateu.io/explorer">
              <bpmn:process id="artworkLoan" isExecutable="false">
                <bpmn:task id="review" name="Curator review"/>
              </bpmn:process>
              <bpmndi:BPMNDiagram id="diagram">
                <bpmndi:BPMNPlane id="plane" bpmnElement="artworkLoan">
                  <bpmndi:BPMNShape id="shape" bpmnElement="review">
                    <dc:Bounds x="80" y="60" width="120" height="80"/>
                  </bpmndi:BPMNShape>
                </bpmndi:BPMNPlane>
              </bpmndi:BPMNDiagram>
            </bpmn:definitions>
            """,
    };
}
