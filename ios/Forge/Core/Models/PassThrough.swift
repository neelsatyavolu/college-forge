import Foundation

/// A JSON object key known only at run time.
struct PassThroughKey: CodingKey {
    let stringValue: String
    var intValue: Int? { nil }
    init(_ stringValue: String) { self.stringValue = stringValue }
    init?(stringValue: String) { self.stringValue = stringValue }
    init?(intValue: Int) { nil }
}

/// A model that keeps the JSON fields it doesn't model and writes them back unchanged. The server replaces
/// whole arrays (`colleges`), so a field the app dropped on the way in would be deleted on the way out.
protocol PassThroughCodable: Codable {
    /// Fields from the server this type doesn't model, sent back as they came.
    var extras: [String: JSONValue] { get set }
    /// A blank value whose stored properties name every modeled field.
    static var blank: Self { get }
}

extension PassThroughCodable {
    /// The JSON keys this type models: its stored property names (they match the server's field names).
    static var modeledKeys: Set<String> {
        Set(Mirror(reflecting: blank).children.compactMap(\.label)).subtracting(["extras"])
    }

    /// The fields in `decoder`'s object that this type doesn't model.
    static func unmodeledFields(in decoder: any Decoder) -> [String: JSONValue] {
        guard let c = try? decoder.container(keyedBy: PassThroughKey.self) else { return [:] }
        let known = modeledKeys
        var out: [String: JSONValue] = [:]
        for key in c.allKeys where !known.contains(key.stringValue) {
            if let value = try? c.decode(JSONValue.self, forKey: key) { out[key.stringValue] = value }
        }
        return out
    }

    /// Writes every modeled field that has a value (nil optionals are left out, as the synthesized encoder
    /// does), then the kept extras.
    func encodePassingThrough(to encoder: any Encoder) throws {
        var c = encoder.container(keyedBy: PassThroughKey.self)
        var written = Set<String>()
        for child in Mirror(reflecting: self).children {
            guard let label = child.label, label != "extras", let value = Self.unwrapped(child.value) else { continue }
            guard let encodable = value as? any Encodable else { continue }
            try c.encode(encodable, forKey: PassThroughKey(label))
            written.insert(label)
        }
        for (key, value) in extras where !written.contains(key) {
            try c.encode(value, forKey: PassThroughKey(key))
        }
    }

    /// The value inside an Optional, or nil when it is nil; non-optionals come back as they are.
    private static func unwrapped(_ value: Any) -> Any? {
        let mirror = Mirror(reflecting: value)
        guard mirror.displayStyle == .optional else { return value }
        return mirror.children.first?.value
    }
}
