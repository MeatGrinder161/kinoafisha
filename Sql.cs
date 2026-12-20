using Microsoft.Data.Sqlite;

static class Sql
{
    static SqliteCommand Command(SqliteConnection db, string sql, object[] values)
    {
        var cmd = db.CreateCommand();
        cmd.CommandText = sql;
        for (int i = 0; i < values.Length; i++) cmd.Parameters.AddWithValue("@" + i, values[i]);
        return cmd;
    }
    public static int Run(this SqliteConnection db, string sql, params object[] values)
    {
        using var cmd = Command(db, sql, values);
        return cmd.ExecuteNonQuery();
    }
    public static List<Dictionary<string, object>> Rows(this SqliteConnection db, string sql, params object[] values)
    {
        using var cmd = Command(db, sql, values);
        using var reader = cmd.ExecuteReader();
        var rows = new List<Dictionary<string, object>>();
        while (reader.Read())
        {
            var row = new Dictionary<string, object>();
            for (int i = 0; i < reader.FieldCount; i++) row[reader.GetName(i)] = reader.GetValue(i);
            rows.Add(row);
        }
        return rows;
    }
}
