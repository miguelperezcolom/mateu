package io.mateu.core.infra.reflection.read;

import java.io.ByteArrayInputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Map;

/**
 * The methods of a class in the order its source declares them. {@link Class#getDeclaredMethods()}
 * promises no order, and in practice it changes from one start of the JVM to the next — so buttons
 * that take their order from it ({@code @Toolbar} without {@code order}) moved around. javac writes
 * the methods into the class file in source order: this reads that order from the class file (its
 * constant pool and method table only). A class whose bytes cannot be read (generated at runtime)
 * falls back to name and descriptor order, which is at least the same on every start.
 */
public final class MethodDeclarationOrder {

  private MethodDeclarationOrder() {}

  /** {@code c}'s declared methods, in declaration order. */
  public static Method[] declaredMethods(Class<?> c) {
    var methods = c.getDeclaredMethods();
    var positions = positionsOf(c);
    Arrays.sort(
        methods,
        Comparator.<Method>comparingInt(
                m -> positions.getOrDefault(m.getName() + descriptorOf(m), Integer.MAX_VALUE))
            .thenComparing(Method::getName)
            .thenComparing(MethodDeclarationOrder::descriptorOf));
    return methods;
  }

  /** name + descriptor → its position in the class file's method table; empty when unreadable. */
  static Map<String, Integer> positionsOf(Class<?> c) {
    var resource = c.getName().replace('.', '/') + ".class";
    var loader =
        c.getClassLoader() != null ? c.getClassLoader() : ClassLoader.getSystemClassLoader();
    try (InputStream in = loader.getResourceAsStream(resource)) {
      return in == null ? Map.of() : positionsOf(in.readAllBytes());
    } catch (IOException | RuntimeException e) {
      return Map.of();
    }
  }

  static Map<String, Integer> positionsOf(byte[] bytes) throws IOException {
    var in = new DataInputStream(new ByteArrayInputStream(bytes));
    if (in.readInt() != 0xCAFEBABE) {
      return Map.of();
    }
    in.readUnsignedShort(); // minor
    in.readUnsignedShort(); // major
    int count = in.readUnsignedShort();
    var utf8 = new String[count];
    for (int i = 1; i < count; i++) {
      int tag = in.readUnsignedByte();
      switch (tag) {
        case 1 -> utf8[i] = in.readUTF();
        case 3, 4 -> in.skipBytes(4); // Integer, Float
        case 5, 6 -> { // Long, Double: two slots
          in.skipBytes(8);
          i++;
        }
        case 7, 8, 16, 19, 20 -> in.skipBytes(2); // Class, String, MethodType, Module, Package
        case 9, 10, 11, 12, 17, 18 -> in.skipBytes(4); // refs, NameAndType, (Invoke)Dynamic
        case 15 -> in.skipBytes(3); // MethodHandle
        default -> {
          return Map.of(); // a constant this reader does not know: no order rather than a wrong one
        }
      }
    }
    in.skipBytes(6); // access flags, this class, super class
    in.skipBytes(2 * in.readUnsignedShort()); // interfaces
    int fields = in.readUnsignedShort();
    for (int i = 0; i < fields; i++) {
      in.skipBytes(6);
      skipAttributes(in);
    }
    int methods = in.readUnsignedShort();
    var positions = new HashMap<String, Integer>();
    for (int i = 0; i < methods; i++) {
      in.skipBytes(2); // access flags
      var name = utf8[in.readUnsignedShort()];
      var descriptor = utf8[in.readUnsignedShort()];
      positions.putIfAbsent(name + descriptor, i);
      skipAttributes(in);
    }
    return positions;
  }

  private static void skipAttributes(DataInputStream in) throws IOException {
    int attributes = in.readUnsignedShort();
    for (int i = 0; i < attributes; i++) {
      in.skipBytes(2);
      in.skipBytes(in.readInt());
    }
  }

  /** The JVM descriptor of {@code m}: {@code (Ljava/lang/String;I)V}. */
  static String descriptorOf(Method m) {
    var sb = new StringBuilder("(");
    for (var p : m.getParameterTypes()) {
      sb.append(descriptorOf(p));
    }
    return sb.append(')').append(descriptorOf(m.getReturnType())).toString();
  }

  private static String descriptorOf(Class<?> t) {
    if (t.isArray()) {
      return t.getName().replace('.', '/');
    }
    if (t == void.class) return "V";
    if (t == boolean.class) return "Z";
    if (t == byte.class) return "B";
    if (t == char.class) return "C";
    if (t == short.class) return "S";
    if (t == int.class) return "I";
    if (t == long.class) return "J";
    if (t == float.class) return "F";
    if (t == double.class) return "D";
    return "L" + t.getName().replace('.', '/') + ";";
  }
}
