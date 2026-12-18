declare module 'vivagraphjs' {
  interface Node<T> { id: string; data: T }
  interface Graph<T, L> {
    addNode(id: string, data: T): Node<T>;
    getNode(id: string): Node<T>;
    addLink(from: string, to: string, data: L): void;
    forEachLinkedNode(id: string, visit: (node: Node<T>, link: { data: L }) => void): void;
  }
  interface Layout<T> {
    setNodePosition(id: string, x: number, y: number): void;
    getNodePosition(id: string): { x: number; y: number };
    pinNode(node: Node<T>, pinned: boolean): void;
    step(): boolean;
    dispose(): void;
  }
  const Viva: {
    Graph: {
      graph<T, L>(): Graph<T, L>;
      Layout: {
        forceDirected<T, L>(graph: Graph<T, L>, options: { springLength: number; gravity: number }): Layout<T>;
      };
    };
  };
  export default Viva;
}
